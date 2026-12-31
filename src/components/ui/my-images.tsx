import { useEffect, useRef, useState } from 'react'
import {
  IconChevronDown,
  IconDots,
  IconFilter,
  IconInfoCircle,
  IconRefresh,
  IconUpload,
} from '@tabler/icons-react'
import { MyImagesGridSkeleton } from '@/components/ui/image-grid-skeleton'
import { CommonUseCategory, ImageWithCaptions } from '@/utils/types'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export type RecencyFilter = 'all' | '24h' | '7d' | '30d' | '1y'
export type UploadsFilter = 'all' | 'mine'
export type CaptionsFilter = 'all' | 'with' | 'without'
export type SortOption =
  | 'newest'
  | 'oldest'
  | 'most_captions'
  | 'fewest_captions'
  | 'most_upvotes'
  | 'fewest_upvotes'

export const PhotoTabContent = ({
  tabName,
  images,
  visibleImages,
  loading,
  hasMore,
  skeletonCount = 16,
  searchTerm,
  handleSearchChange,
  recency,
  handleRecencyChange,
  category,
  handleCategoryChange,
  categories,
  uploads,
  handleUploadsChange,
  captionsFilter,
  handleCaptionsFilterChange,
  sortBy,
  handleSortByChange,
  handleImageSelect,
  onCrackAgain,
  onViewDetails,
  isCracking = false,
  onUploadImage,
  isUploading = false,
  loadMore,
  emptyMessage,
}: {
  tabName: string
  images: ImageWithCaptions[]
  visibleImages: ImageWithCaptions[]
  loading: boolean
  hasMore: boolean
  skeletonCount?: number
  searchTerm: string
  handleSearchChange: (value: string) => void
  recency: RecencyFilter
  handleRecencyChange: (value: RecencyFilter) => void
  category: string
  handleCategoryChange: (value: string) => void
  categories: CommonUseCategory[]
  uploads: UploadsFilter
  handleUploadsChange: (value: UploadsFilter) => void
  captionsFilter: CaptionsFilter
  handleCaptionsFilterChange: (value: CaptionsFilter) => void
  sortBy: SortOption
  handleSortByChange: (value: SortOption) => void
  handleImageSelect: (imageId: string) => void
  onCrackAgain: (image: ImageWithCaptions) => void
  onViewDetails: (image: ImageWithCaptions) => void
  isCracking?: boolean
  onUploadImage: (file: File) => void
  isUploading?: boolean
  loadMore: () => void
  emptyMessage: string
}) => {
  const loadMoreRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [isFiltersOpen, setIsFiltersOpen] = useState(false)

  useEffect(() => {
    if (!hasMore || loading) return
    const target = loadMoreRef.current
    if (!target) return

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore()
        }
      },
      { rootMargin: '300px' }
    )

    observer.observe(target)
    return () => observer.disconnect()
  }, [hasMore, loading, loadMore])

  const THUMBNAIL_SIZES = [320, 480, 640, 750, 828, 1080, 1200, 1920, 2048, 3840] as const

  const parseImageUrl = (url: string) => {
    // expects: https://images.domain.com/<userId>/<imageId>.<ext>
    const match = url.match(/https?:\/\/[^\/]+\/([^\/]+)\/([^\/\?]+)\.([^\/\?\s]+)/)
    if (match) {
      const [, userId, imageId, extension] = match
      return { userId, imageId, extension }
    }
    return null
  }

  const buildThumbSources = (url: string) => {
    const info = parseImageUrl(url)
    if (!info) {
      return {
        displayUrl: url,
        srcSet: '',
      }
    }
    const baseUrl = url.split('/').slice(0, 3).join('/')
    const basePath = `${baseUrl}/${info.userId}/${info.imageId}`
    const srcSet = THUMBNAIL_SIZES.map(
      (s) => `${basePath}-${s}.${info.extension} ${s}w`
    ).join(', ')
    const displayUrl = `${basePath}-${THUMBNAIL_SIZES.find((s) => s >= 640) || 640}.${info.extension}`
    return { displayUrl, srcSet }
  }

  const GRID_SIZES =
    '(max-width: 640px) 50vw, (max-width: 768px) 33vw,' +
    '(max-width: 1024px) 25vw, (max-width: 1280px) 20vw, 16vw'

  const selectTriggerClass =
    'w-full bg-background border border-primary/20 hover:border-primary/40 text-foreground focus:border-primary focus:ring-0 focus:ring-offset-0 focus-visible:ring-0 focus-visible:ring-offset-0 transition-colors'
  const selectContentClass = 'bg-background border border-primary/20'
  const selectItemClass =
    'focus:bg-primary/10 focus:text-primary hover:bg-primary/10 hover:text-primary'

  return (
    <div className="flex-1 w-full flex flex-col gap-8 items-center justify-center relative">
      {/* Header with search and filters */}
      <div className="w-full">
        <div className="w-full max-w-7xl mx-auto px-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-base sm:text-2xl font-normal flex items-center gap-2 text-primary">
              {tabName}
            </h1>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.heic"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) {
                    onUploadImage(file)
                  }
                  event.target.value = ''
                }}
              />
              <button
                type="button"
                disabled={isUploading}
                onClick={() => fileInputRef.current?.click()}
                className="flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors duration-200"
              >
                <IconUpload className="w-4 h-4" />
                <span>{isUploading ? 'Uploading...' : 'Upload Image'}</span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Input
              value={searchTerm}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Search photos"
              className="h-[40px] flex-1 max-w-[520px] text-left"
              aria-label={`${tabName} search`}
            />
            <button
              type="button"
              onClick={() => setIsFiltersOpen((prev) => !prev)}
              aria-expanded={isFiltersOpen}
              className={`flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm transition-colors duration-200 ${
                isFiltersOpen
                  ? 'bg-primary/15 border-primary text-primary'
                  : 'bg-background/30 border-primary/20 text-primary hover:border-primary/40'
              }`}
            >
              <IconFilter className="w-4 h-4" />
              <span>Filters</span>
              <IconChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${
                  isFiltersOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          {/* Collapsible Filters Menu */}
          {isFiltersOpen && (
            <div className="rounded-lg border border-primary/20 bg-background/40 p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                {/* Recency */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Recency
                  </label>
                  <Select
                    value={recency}
                    onValueChange={(value) => handleRecencyChange(value as RecencyFilter)}
                  >
                    <SelectTrigger className={selectTriggerClass} aria-label="Recency">
                      <SelectValue placeholder="All time" />
                    </SelectTrigger>
                    <SelectContent className={selectContentClass}>
                      <SelectItem value="all" className={selectItemClass}>
                        All time
                      </SelectItem>
                      <SelectItem value="24h" className={selectItemClass}>
                        Past 24 hours
                      </SelectItem>
                      <SelectItem value="7d" className={selectItemClass}>
                        Past 7 days
                      </SelectItem>
                      <SelectItem value="30d" className={selectItemClass}>
                        Past 30 days
                      </SelectItem>
                      <SelectItem value="1y" className={selectItemClass}>
                        Past year
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Category */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Category
                  </label>
                  <Select value={category} onValueChange={handleCategoryChange}>
                    <SelectTrigger className={selectTriggerClass} aria-label="Category">
                      <SelectValue placeholder="All categories" />
                    </SelectTrigger>
                    <SelectContent className={selectContentClass}>
                      <SelectItem value="all" className={selectItemClass}>
                        All categories
                      </SelectItem>
                      {categories.map((cat) => (
                        <SelectItem
                          key={cat.id}
                          value={cat.id.toString()}
                          className={selectItemClass}
                        >
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Uploads */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Uploads
                  </label>
                  <Select
                    value={uploads}
                    onValueChange={(value) => handleUploadsChange(value as UploadsFilter)}
                  >
                    <SelectTrigger className={selectTriggerClass} aria-label="Uploads">
                      <SelectValue placeholder="All uploads" />
                    </SelectTrigger>
                    <SelectContent className={selectContentClass}>
                      <SelectItem value="all" className={selectItemClass}>
                        All uploads
                      </SelectItem>
                      <SelectItem value="mine" className={selectItemClass}>
                        My uploads
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Captions */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Captions
                  </label>
                  <Select
                    value={captionsFilter}
                    onValueChange={(value) =>
                      handleCaptionsFilterChange(value as CaptionsFilter)
                    }
                  >
                    <SelectTrigger className={selectTriggerClass} aria-label="Captions">
                      <SelectValue placeholder="All" />
                    </SelectTrigger>
                    <SelectContent className={selectContentClass}>
                      <SelectItem value="all" className={selectItemClass}>
                        All
                      </SelectItem>
                      <SelectItem value="with" className={selectItemClass}>
                        Have captions
                      </SelectItem>
                      <SelectItem value="without" className={selectItemClass}>
                        Don&apos;t have captions
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Sorting */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground">
                    Sort by
                  </label>
                  <Select
                    value={sortBy}
                    onValueChange={(value) => handleSortByChange(value as SortOption)}
                  >
                    <SelectTrigger className={selectTriggerClass} aria-label="Sort by">
                      <SelectValue placeholder="Most recent" />
                    </SelectTrigger>
                    <SelectContent className={selectContentClass}>
                      <SelectItem value="newest" className={selectItemClass}>
                        Most recent
                      </SelectItem>
                      <SelectItem value="oldest" className={selectItemClass}>
                        Least recent
                      </SelectItem>
                      <SelectItem value="most_captions" className={selectItemClass}>
                        Most captions
                      </SelectItem>
                      <SelectItem value="fewest_captions" className={selectItemClass}>
                        Fewest captions
                      </SelectItem>
                      <SelectItem value="most_upvotes" className={selectItemClass}>
                        Most upvotes
                      </SelectItem>
                      <SelectItem value="fewest_upvotes" className={selectItemClass}>
                        Fewest upvotes
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Image Grid */}
      {loading ? (
        <div className="w-full max-w-7xl mx-auto">
          <MyImagesGridSkeleton count={skeletonCount} />
        </div>
      ) : images.length > 0 ? (
        <div className="w-full max-w-7xl mx-auto">
          <div
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4
                       gap-3 sm:gap-4 
                       md:gap-5 lg:gap-6"
          >
            {visibleImages.map((image) => {
              const { displayUrl, srcSet } = buildThumbSources(image.url)
              return (
                <div
                  key={image.id}
                  className="relative rounded-lg overflow-hidden cursor-pointer group
                            aspect-[5/6] bg-gray-100 dark:bg-gray-800
                            border-[3px] border-[#555555]/33"
                  style={{ borderRadius: '25%' }}
                  onClick={() => handleImageSelect(image.id)}
                >
                  <img
                    src={displayUrl}
                    srcSet={srcSet}
                    sizes={GRID_SIZES}
                    alt={`Image ${image.id}`}
                    className="absolute inset-0 w-full h-full object-cover
                               transition-transform duration-300 group-hover:scale-105"
                    loading="lazy"
                  />
                  <div
                    className="absolute top-2 right-2 z-10"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label="Image actions"
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 hover:bg-black text-white border border-white/20 shadow-md opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 transition-opacity duration-200"
                        >
                          <IconDots className="w-4 h-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          disabled={isCracking}
                          onSelect={() => onCrackAgain(image)}
                          className="cursor-pointer gap-2"
                        >
                          <IconRefresh className="w-4 h-4" />
                          <span>Crack again</span>
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => onViewDetails(image)}
                          className="cursor-pointer gap-2"
                        >
                          <IconInfoCircle className="w-4 h-4" />
                          <span>Details</span>
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Infinite scroll sentinel */}
          {hasMore && <div ref={loadMoreRef} className="h-8 w-full" aria-hidden="true" />}
        </div>
      ) : (
        <p className="text-muted-foreground">{emptyMessage}</p>
      )}
    </div>
  )
}

export default PhotoTabContent
