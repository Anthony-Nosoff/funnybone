'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  fetchCommonUseCategoriesAction,
  fetchImagesGalleryAction,
} from '@/app/actions/images'
import { deleteImageAction } from '@/app/actions/images/delete-image'
import { deleteCaptionsByImageAction } from '@/app/actions/captions/delete-captions-by-image'
import { generatePresignedUrl, uploadImageFromUrl } from '@/app/actions/captions'
import { uploadImageViaSignedUrl } from '@/utils/upload-image-signed-url'
import { hasValidImageExtension, validExtensions } from '@/utils/valid-extension'
import { useToast } from '@/hooks/use-toast'
import { CaptionModal } from '@/components/ui/caption-modal'
import LoadingScreen from '@/components/LoadingScreen'
import { useCaptionGeneration } from '@/hooks/useCaptionGeneration'
import { CommonUseCategory, ImageWithCaptions } from '@/utils/types'
import { toggleCaptionSave } from '@/utils/toggle-caption-save'
import { roastAgain } from '@/utils/roast-again'
import { loadSavedCaptionIds } from '@/utils/saved-caption-ids'
import { useRouter } from 'next/navigation'
import {
  CaptionsFilter,
  PhotoTabContent,
  RecencyFilter,
  SortOption,
  UploadsFilter,
} from '@/components/ui/my-images'
import { checkAuthStatusAction } from '@/app/actions/auth/check-auth-status'
import DeleteConfirmationModal from '@/components/ui/deleteConfirmationModal'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const RECENCY_MS: Record<Exclude<RecencyFilter, 'all'>, number> = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  '1y': 365 * 24 * 60 * 60 * 1000,
}

const getImageTimestamp = (image: ImageWithCaptions) =>
  new Date(image.created_datetime_utc ?? 0).getTime()

const getImageUpvotes = (image: ImageWithCaptions) =>
  (image.captions ?? []).reduce((sum, caption) => sum + (caption.like_count ?? 0), 0)

const SCROLL_BATCH_SIZE = 16

export default function UserImagesPage() {
  const [images, setImages] = useState<ImageWithCaptions[]>([])
  const [categories, setCategories] = useState<CommonUseCategory[]>([])
  const [showCarousel, setShowCarousel] = useState(false)
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null)
  const generation = useCaptionGeneration()
  const cancelGeneration = generation.cancel
  const loadingRoast = generation.isLoading
  const [loadingImages, setLoadingImages] = useState(true)
  const [isUploading, setIsUploading] = useState(false)
  const [detailsImage, setDetailsImage] = useState<ImageWithCaptions | null>(null)
  const [savedCaptions, setSavedCaptions] = useState<string[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const [currentCaptionIndex, setCurrentCaptionIndex] = useState(0)

  // Search & filter states
  const [searchTerm, setSearchTerm] = useState('')
  const [recency, setRecency] = useState<RecencyFilter>('all')
  const [category, setCategory] = useState<string>('all')
  const [uploads, setUploads] = useState<UploadsFilter>('all')
  const [captionsFilter, setCaptionsFilter] = useState<CaptionsFilter>('all')
  const [sortBy, setSortBy] = useState<SortOption>('newest')

  const { toast } = useToast()
  const router = useRouter()

  // Infinite scroll state
  const [visibleCount, setVisibleCount] = useState(SCROLL_BATCH_SIZE)

  useEffect(() => {
    const loadData = async () => {
      try {
        const [galleryImages, fetchedCategories] = await Promise.all([
          fetchImagesGalleryAction(),
          fetchCommonUseCategoriesAction().catch((err) => {
            console.error('Error fetching categories:', err)
            return [] as CommonUseCategory[]
          }),
        ])
        setImages(galleryImages)
        setCategories(fetchedCategories)
      } catch (error) {
        console.error('Error fetching images:', error)
        toast({
          title: 'Error',
          description: 'Failed to load images.',
        })
      } finally {
        setLoadingImages(false)
      }
    }

    loadData()
    loadUserInfo()
  }, [toast])

  // Bootstrap saved captions so carousel can reflect initial save state
  useEffect(() => {
    loadSavedCaptionIds().then(setSavedCaptions)
  }, [])

  const loadUserInfo = async () => {
    try {
      const { userId: currentUserId } = await checkAuthStatusAction()
      setUserId(currentUserId)
    } catch (error) {
      console.error('Error loading user info:', error)
      setUserId(null)
    }
  }

  const handleImageSelect = (imageId: string) => {
    setSelectedImageId(imageId)
    setShowCarousel(true)
  }

  const closeCarousel = useCallback(() => {
    cancelGeneration()
    setShowCarousel(false)
    setSelectedImageId(null)
  }, [cancelGeneration])

  const handleCrackNewImage = () => {
    closeCarousel()
    router.push('/new')
  }

  const currentImage = useMemo(
    () => (selectedImageId ? images.find((img) => img.id === selectedImageId) ?? null : null),
    [images, selectedImageId]
  )

  const isOwnerImage = Boolean(currentImage && userId && currentImage.profile_id === userId)
  const hasOwnCaptions = Boolean(
    currentImage &&
      userId &&
      currentImage.captions.some((caption) => caption.profile_id === userId)
  )

  const handleDeleteCurrentImage = async () => {
    if (!currentImage) return

    try {
      if (isOwnerImage) {
        await deleteImageAction(currentImage.url)
        setImages((prev) => prev.filter((img) => img.id !== currentImage.id))
        toast({
          title: 'Deleted',
          description: 'Your uploaded image and captions have been deleted.',
        })
      } else if (hasOwnCaptions) {
        await deleteCaptionsByImageAction(currentImage.id)
        setImages((prev) =>
          prev.map((img) =>
            img.id === currentImage.id
              ? {
                  ...img,
                  captions: img.captions.filter((c) => c.profile_id !== userId),
                }
              : img
          )
        )
        toast({
          title: 'Deleted',
          description: 'Your captions were removed from this image.',
        })
      }

      closeCarousel()
    } catch (error) {
      console.error('Delete failed:', error)
      toast({
        title: 'Error',
        description: 'Failed to delete image or captions.',
      })
    }
  }

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showCarousel) {
        closeCarousel()
      }
    }

    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [showCarousel, closeCarousel])

  useEffect(() => {
    if (selectedImageId !== null) {
      setCurrentCaptionIndex(0)
    }
  }, [selectedImageId])

  const roastImage = async (targetImage: ImageWithCaptions | null = currentImage) => {
    if (loadingRoast || !targetImage) return

    await roastAgain({
      kind: 'my-images',
      toast,
      generation,
      imageId: targetImage.id,
      imageUrl: targetImage.url,
      applyNewCaptions: (captions) => {
        setImages((prev) =>
          prev.map((img) =>
            img.id === targetImage.id
              ? { ...img, captions: [...captions, ...img.captions] }
              : img
          )
        )
        setCurrentCaptionIndex(0)
        setSelectedImageId(targetImage.id)
        setShowCarousel(true)
      },
    })
  }

  const handleUploadImage = async (file: File) => {
    if (!hasValidImageExtension(file.name)) {
      toast({
        title: 'Invalid Image Type',
        description: `Please upload an image with one of these types: ${Array.from(
          validExtensions
        ).join(', ')}`,
      })
      return
    }

    setIsUploading(true)
    try {
      const contentType = file.type.includes('/')
        ? `image/${file.type.split('/')[1]}`
        : 'image/jpeg'
      const { presignedUrl, cdnUrl } = await generatePresignedUrl(contentType)
      await uploadImageViaSignedUrl(file, presignedUrl)
      const uploadedImageId = await uploadImageFromUrl(cdnUrl, false)

      const newImage: ImageWithCaptions = {
        id: uploadedImageId,
        url: cdnUrl,
        profile_id: userId,
        created_datetime_utc: new Date().toISOString(),
        captions: [],
        category_ids: [],
      }

      setImages((prev) => [newImage, ...prev])
      setSelectedImageId(uploadedImageId)
      setShowCarousel(true)
    } catch (error) {
      console.error('Error uploading image:', error)
      toast({
        title: 'Upload Failed',
        description:
          error instanceof Error ? error.message : 'Failed to upload image.',
      })
    } finally {
      setIsUploading(false)
    }
  }

  const handleSlideSave = (captionId: string) =>
    toggleCaptionSave({
      captionId,
      savedCaptions,
      setSavedCaptions,
      toast,
    })

  const normalizedSearchTerm = searchTerm.trim().toLowerCase()

  const filteredAndSortedImages = useMemo(() => {
    const now = Date.now()
    const recencyCutoff = recency === 'all' ? null : now - RECENCY_MS[recency]
    const categoryId = category === 'all' ? null : Number(category)

    const filtered = images.filter((image) => {
      if (normalizedSearchTerm) {
        const matchId = image.id?.toLowerCase().includes(normalizedSearchTerm)
        const matchUrl = image.url?.toLowerCase().includes(normalizedSearchTerm)
        const matchDescription = String(image.image_description ?? '')
          .toLowerCase()
          .includes(normalizedSearchTerm)
        const matchAdditionalContext = String(image.additional_context ?? '')
          .toLowerCase()
          .includes(normalizedSearchTerm)
        const matchCelebrityRecognition = String(image.celebrity_recognition ?? '')
          .toLowerCase()
          .includes(normalizedSearchTerm)
        const matchCaption = image.captions?.some((caption) =>
          caption.content?.toLowerCase().includes(normalizedSearchTerm)
        )

        if (
          !(
            matchId ||
            matchUrl ||
            matchDescription ||
            matchAdditionalContext ||
            matchCelebrityRecognition ||
            matchCaption
          )
        ) {
          return false
        }
      }

      if (recencyCutoff !== null && getImageTimestamp(image) < recencyCutoff) {
        return false
      }

      if (categoryId !== null && !(image.category_ids ?? []).includes(categoryId)) {
        return false
      }

      if (uploads === 'mine' && (!userId || image.profile_id !== userId)) {
        return false
      }

      const captionCount = image.captions?.length ?? 0
      if (captionsFilter === 'with' && captionCount === 0) {
        return false
      }
      if (captionsFilter === 'without' && captionCount > 0) {
        return false
      }

      return true
    })

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return getImageTimestamp(a) - getImageTimestamp(b)
        case 'most_captions': {
          const diff = (b.captions?.length ?? 0) - (a.captions?.length ?? 0)
          return diff !== 0 ? diff : getImageTimestamp(b) - getImageTimestamp(a)
        }
        case 'fewest_captions': {
          const diff = (a.captions?.length ?? 0) - (b.captions?.length ?? 0)
          return diff !== 0 ? diff : getImageTimestamp(b) - getImageTimestamp(a)
        }
        case 'most_upvotes': {
          const diff = getImageUpvotes(b) - getImageUpvotes(a)
          return diff !== 0 ? diff : getImageTimestamp(b) - getImageTimestamp(a)
        }
        case 'fewest_upvotes': {
          const diff = getImageUpvotes(a) - getImageUpvotes(b)
          return diff !== 0 ? diff : getImageTimestamp(b) - getImageTimestamp(a)
        }
        case 'newest':
        default:
          return getImageTimestamp(b) - getImageTimestamp(a)
      }
    })
  }, [
    images,
    normalizedSearchTerm,
    recency,
    category,
    uploads,
    userId,
    captionsFilter,
    sortBy,
  ])

  const visibleImages = filteredAndSortedImages.slice(0, visibleCount)
  const hasMore = visibleCount < filteredAndSortedImages.length

  const loadMore = useCallback(() => {
    setVisibleCount((prev) => prev + SCROLL_BATCH_SIZE)
  }, [])

  const handleSearchChange = (value: string) => {
    setSearchTerm(value)
    setVisibleCount(SCROLL_BATCH_SIZE)
  }

  const handleRecencyChange = (value: RecencyFilter) => {
    setRecency(value)
    setVisibleCount(SCROLL_BATCH_SIZE)
  }

  const handleCategoryChange = (value: string) => {
    setCategory(value)
    setVisibleCount(SCROLL_BATCH_SIZE)
  }

  const handleUploadsChange = (value: UploadsFilter) => {
    setUploads(value)
    setVisibleCount(SCROLL_BATCH_SIZE)
  }

  const handleCaptionsFilterChange = (value: CaptionsFilter) => {
    setCaptionsFilter(value)
    setVisibleCount(SCROLL_BATCH_SIZE)
  }

  const handleSortByChange = (value: SortOption) => {
    setSortBy(value)
    setVisibleCount(SCROLL_BATCH_SIZE)
  }

  const communityDeleteDescription = [
    'Are you sure you want to delete your captions for this image?',
    'The image will remain public, but all your captions for it will be removed.',
  ].join(' ')
  const uploadedDeleteDescription =
    'Are you sure you want to delete this image and all of your captions generated for it?'

  const modalItems =
    currentImage?.captions?.map((caption) => ({
      id: caption.id,
      content: caption.content,
      imageUrl: currentImage.url,
      isPublic: caption.is_public,
      isOwner: caption.profile_id === userId,
    })) ?? []

  const modalActionButtons = (
    <>
      <button
        onClick={handleCrackNewImage}
        className="bg-primary text-primary-foreground px-6 py-3 rounded-lg 
                        font-semibold hover:bg-primary/90 transition-colors 
                        duration-200 flex items-center gap-2"
      >
        <svg
          className="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 4v16m8-8H4"
          />
        </svg>
        Crack New Image
      </button>

      <button
        onClick={() => roastImage()}
        className="bg-white/10 text-white px-6 py-3 rounded-lg font-semibold 
                          hover:bg-white/20 transition-colors duration-200 flex items-center 
                          gap-2 border border-white/20"
      >
        <svg
          className="w-5 h-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 
                                11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
          />
        </svg>
        Crack This Again
      </button>

      {currentImage && (isOwnerImage || hasOwnCaptions) && (
        <DeleteConfirmationModal
          onConfirmDelete={handleDeleteCurrentImage}
          itemName={isOwnerImage ? 'this image' : 'your captions'}
          description={
            isOwnerImage ? uploadedDeleteDescription : communityDeleteDescription
          }
        />
      )}
    </>
  )

  const modalActions = (
    <div
      className="flex flex-col sm:flex-row gap-4 
                      justify-center items-center mt-8"
    >
      {modalActionButtons}
    </div>
  )

  const modalEmptyState = (
    <div className="text-center text-white">
      {currentImage && (
        <img
          src={currentImage.url}
          alt={`Image ${currentImage.id}`}
          className="h-[50vh] w-auto max-w-full object-contain rounded-lg mb-6 mx-auto"
        />
      )}
      <p className="text-lg mb-4">No captions available for this image</p>
      <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
        {modalActionButtons}
      </div>
    </div>
  )

  const hasActiveFilters =
    Boolean(normalizedSearchTerm) ||
    recency !== 'all' ||
    category !== 'all' ||
    uploads !== 'all' ||
    captionsFilter !== 'all'

  return (
    <div>
      <PhotoTabContent
        tabName="Images"
        images={filteredAndSortedImages}
        visibleImages={visibleImages}
        loading={loadingImages}
        hasMore={hasMore}
        skeletonCount={SCROLL_BATCH_SIZE}
        searchTerm={searchTerm}
        handleSearchChange={handleSearchChange}
        recency={recency}
        handleRecencyChange={handleRecencyChange}
        category={category}
        handleCategoryChange={handleCategoryChange}
        categories={categories}
        uploads={uploads}
        handleUploadsChange={handleUploadsChange}
        captionsFilter={captionsFilter}
        handleCaptionsFilterChange={handleCaptionsFilterChange}
        sortBy={sortBy}
        handleSortByChange={handleSortByChange}
        handleImageSelect={handleImageSelect}
        onCrackAgain={roastImage}
        onViewDetails={setDetailsImage}
        isCracking={loadingRoast}
        onUploadImage={handleUploadImage}
        isUploading={isUploading}
        loadMore={loadMore}
        emptyMessage={
          hasActiveFilters
            ? 'No photos match your search or filters.'
            : 'No images available.'
        }
      />

      {/* Image Details Dialog */}
      <Dialog
        open={Boolean(detailsImage)}
        onOpenChange={(open) => {
          if (!open) setDetailsImage(null)
        }}
      >
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Image Details</DialogTitle>
          </DialogHeader>
          {detailsImage && (
            <div className="space-y-4">
              <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
                <img
                  src={detailsImage.url}
                  alt={`Image ${detailsImage.id}`}
                  className="max-h-64 w-full object-contain mx-auto"
                />
              </div>
              <dl className="grid grid-cols-1 gap-2 text-sm">
                <div className="flex justify-between gap-4 border-b border-border/50 pb-2">
                  <dt className="text-muted-foreground">Uploaded</dt>
                  <dd className="text-right">
                    {detailsImage.created_datetime_utc
                      ? new Date(detailsImage.created_datetime_utc).toLocaleString()
                      : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-border/50 pb-2">
                  <dt className="text-muted-foreground">Captions</dt>
                  <dd>{detailsImage.captions.length}</dd>
                </div>
                <div className="flex justify-between gap-4 border-b border-border/50 pb-2">
                  <dt className="text-muted-foreground">Total upvotes</dt>
                  <dd>{getImageUpvotes(detailsImage)}</dd>
                </div>
                {detailsImage.category_ids && detailsImage.category_ids.length > 0 && (
                  <div className="flex justify-between gap-4 border-b border-border/50 pb-2">
                    <dt className="text-muted-foreground">Categories</dt>
                    <dd className="text-right">
                      {detailsImage.category_ids
                        .map(
                          (catId) =>
                            categories.find((cat) => cat.id === catId)?.name ??
                            String(catId)
                        )
                        .join(', ')}
                    </dd>
                  </div>
                )}
                {detailsImage.image_description && (
                  <div className="space-y-1 border-b border-border/50 pb-2">
                    <dt className="text-muted-foreground">Description</dt>
                    <dd>{detailsImage.image_description}</dd>
                  </div>
                )}
                {detailsImage.additional_context && (
                  <div className="space-y-1 border-b border-border/50 pb-2">
                    <dt className="text-muted-foreground">Additional context</dt>
                    <dd>{detailsImage.additional_context}</dd>
                  </div>
                )}
                {detailsImage.celebrity_recognition && (
                  <div className="space-y-1">
                    <dt className="text-muted-foreground">Celebrity recognition</dt>
                    <dd>{detailsImage.celebrity_recognition}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Carousel Modal */}
      {showCarousel && currentImage && (
        <CaptionModal
          items={modalItems}
          currentIndex={currentCaptionIndex}
          onClose={closeCarousel}
          onIndexChange={setCurrentCaptionIndex}
          savedCaptionIds={savedCaptions}
          onSave={handleSlideSave}
          actions={modalItems.length > 0 ? modalActions : undefined}
          emptyState={modalEmptyState}
        />
      )}

      {loadingRoast && (
        <LoadingScreen
          onContinueBrowsing={generation.continueBrowsing}
          job={generation.progress}
        />
      )}
    </div>
  )
}
