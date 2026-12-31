'use server'

import { createClient } from '@/utils/supabase/server'
import type { ImageWithCaptions } from '@/utils/types'

const chunkArray = <T,>(items: T[], size: number): T[][] => {
  if (size <= 0) {
    return [items]
  }
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

export const fetchImagesGalleryAction = async (): Promise<ImageWithCaptions[]> => {
  const supabase = await createClient()
  const maxIdsPerBatch = 50
  const pageSize = 500

  const imageSelectFields = [
    'id',
    'url',
    'profile_id',
    'created_datetime_utc',
    'image_description',
    'additional_context',
    'celebrity_recognition',
  ]
  const fallbackImageFields = [
    'id',
    'url',
    'profile_id',
    'created_datetime_utc',
    'image_description',
  ]
  const captionSelectFields =
    'id, content, image_id, is_public, profile_id, created_datetime_utc, like_count' as const

  const sortCaptions = (captions: any[]) => {
    if (!captions.some((caption) => caption?.created_datetime_utc)) {
      return captions
    }
    return [...captions].sort((a, b) => {
      const aTime = new Date(a.created_datetime_utc ?? 0).getTime()
      const bTime = new Date(b.created_datetime_utc ?? 0).getTime()
      return bTime - aTime
    })
  }

  const normalizeCaptions = (image: any) => ({
    ...image,
    captions: sortCaptions(Array.isArray(image?.captions) ? image.captions : []),
  })

  const buildSelect = (fields: string[], includeCaptions: boolean) =>
    includeCaptions
      ? `${fields.join(', ')}, captions (${captionSelectFields})`
      : fields.join(', ')

  const fetchImagesPage = async (
    fields: string[],
    pageIndex: number,
    includeCaptions: boolean
  ) =>
    supabase
      .from('images')
      .select(buildSelect(fields, includeCaptions))
      .order('created_datetime_utc', { ascending: false })
      .range(pageIndex * pageSize, (pageIndex + 1) * pageSize - 1)

  const fetchAllImages = async (includeCaptions: boolean) => {
    const images: any[] = []
    let imageFields = imageSelectFields
    let usingFallbackFields = false
    let pageIndex = 0

    while (true) {
      let { data: pageImages, error: imagesError } = await fetchImagesPage(
        imageFields,
        pageIndex,
        includeCaptions
      )

      if (imagesError && !usingFallbackFields) {
        console.warn(
          'Primary gallery images query failed, retrying with fallback fields:',
          imagesError.message
        )
        usingFallbackFields = true
        imageFields = fallbackImageFields
        const fallbackResult = await fetchImagesPage(
          imageFields,
          pageIndex,
          includeCaptions
        )
        pageImages = fallbackResult.data
        imagesError = fallbackResult.error
      }

      if (imagesError) {
        console.error('Error fetching gallery images:', imagesError.message)
        throw new Error('Failed to fetch images.')
      }

      if (!pageImages || pageImages.length === 0) {
        break
      }

      const validImages = pageImages.filter((img: any) => Boolean(img?.url))
      const normalizedImages = includeCaptions
        ? validImages.map(normalizeCaptions)
        : validImages

      images.push(...normalizedImages)
      pageIndex += 1

      if (pageImages.length < pageSize) {
        break
      }
    }

    return images
  }

  const fetchCaptionsByImageIds = async (imageIds: string[]) => {
    const captionsByImageId = new Map<string, any[]>()
    if (imageIds.length === 0) {
      return captionsByImageId
    }

    const imageChunks = chunkArray(imageIds, maxIdsPerBatch)
    for (const chunk of imageChunks) {
      let captionPage = 0
      while (true) {
        const { data: captions, error: captionsError } = await supabase
          .from('captions')
          .select(captionSelectFields)
          .in('image_id', chunk)
          .order('created_datetime_utc', { ascending: false })
          .range(captionPage * pageSize, (captionPage + 1) * pageSize - 1)

        if (captionsError) {
          console.error('Error fetching captions:', captionsError.message)
          throw new Error('Failed to fetch captions.')
        }

        if (!captions || captions.length === 0) {
          break
        }

        for (const caption of captions) {
          const imageId = caption?.image_id
          if (!imageId) continue
          const existing = captionsByImageId.get(imageId)
          if (existing) {
            existing.push(caption)
          } else {
            captionsByImageId.set(imageId, [caption])
          }
        }

        captionPage += 1
        if (captions.length < pageSize) {
          break
        }
      }
    }

    return captionsByImageId
  }

  const fetchCategoryMappings = async () => {
    const categoriesByImageId = new Map<string, number[]>()
    let pageIndex = 0

    while (true) {
      const { data: mappings, error } = await supabase
        .from('common_use_category_image_mappings')
        .select('image_id, common_use_category_id')
        .range(pageIndex * pageSize, (pageIndex + 1) * pageSize - 1)

      if (error) {
        console.warn('Error fetching category mappings:', error.message)
        return categoriesByImageId
      }

      if (!mappings || mappings.length === 0) {
        break
      }

      for (const mapping of mappings) {
        if (!mapping.image_id || mapping.common_use_category_id == null) continue
        const categoryId = Number(mapping.common_use_category_id)
        const existing = categoriesByImageId.get(mapping.image_id)
        if (existing) {
          if (!existing.includes(categoryId)) {
            existing.push(categoryId)
          }
        } else {
          categoriesByImageId.set(mapping.image_id, [categoryId])
        }
      }

      pageIndex += 1
      if (mappings.length < pageSize) {
        break
      }
    }

    return categoriesByImageId
  }

  let allImages: any[] = []
  try {
    allImages = await fetchAllImages(true)
  } catch (error) {
    console.warn('Nested gallery captions query failed, retrying separately:', error)
    allImages = await fetchAllImages(false)
    if (allImages.length > 0) {
      const imageIds = Array.from(
        new Set(allImages.map((image: any) => image.id).filter(Boolean))
      )
      const captionsByImageId = await fetchCaptionsByImageIds(imageIds)
      allImages = allImages.map((image: any) => ({
        ...image,
        captions: sortCaptions(captionsByImageId.get(image.id) ?? []),
      }))
    }
  }

  const categoriesByImageId = await fetchCategoryMappings()

  return allImages.map((image: any) => ({
    ...image,
    category_ids: categoriesByImageId.get(image.id) ?? [],
  }))
}
