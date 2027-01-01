import * as React from "react"

import { useImageThumbnail } from "@/hooks/useImageThumbnail"
import { useProfileImageSource } from "@/hooks/useProfileImageSource"
import type { ImetaEntry } from "@/lib/imeta"
import { markIfAlreadyLoaded, markImageLoaded } from "@/lib/fadeOnLoad"
import { cn } from "@/lib/utils"
import { type AvatarShape, isEmoji, getAvatarMaskUrl, isValidAvatarShape, shapedAvatarBorderStyle } from "@/lib/avatarShape"

/**
 * Shared ref so AvatarFallback can check if a sibling AvatarImage
 * has a src without needing state or effects. Mutating a ref during
 * render is safe — it doesn't trigger re-renders.
 */
const AvatarHasSrcContext = React.createContext<React.MutableRefObject<boolean>>({ current: false })

/** Context so children can inherit the shape for their own styling. */
const AvatarShapeContext = React.createContext<AvatarShape | undefined>(undefined)

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Avatar mask shape. Defaults to "circle" (the standard rounded-full). */
  shape?: AvatarShape;
  /** Whether it's set off from what's behind it, such as a banner. The size includes the outline. */
  outlined?: boolean;
}

const Avatar = React.forwardRef<HTMLDivElement, AvatarProps>(
  ({ className, children, shape, outlined, style, ...props }, ref) => {
    const hasSrcRef = React.useRef(false)
    // Reset per render so stale values don't persist
    hasSrcRef.current = false

    // Check if shape is valid (emoji)
    const hasValidShape = !!shape && isValidAvatarShape(shape)
    const isEmojiShape = hasValidShape && isEmoji(shape)
    const hasCustomShape = isEmojiShape

    // Compute mask URL synchronously — getAvatarMaskUrl renders the emoji
    // to a canvas and caches the data-URL, so subsequent calls are instant.
    // This avoids a flash of the unmasked square avatar on first paint.
    const maskUrl = hasCustomShape && shape ? getAvatarMaskUrl(shape) : ''

    const mergedStyle = React.useMemo<React.CSSProperties>(() => {
      if (maskUrl) {
        return {
          ...style,
          WebkitMaskImage: `url(${maskUrl})`,
          maskImage: `url(${maskUrl})`,
          WebkitMaskSize: 'contain',
          maskSize: 'contain' as string,
          WebkitMaskRepeat: 'no-repeat',
          maskRepeat: 'no-repeat' as string,
          WebkitMaskPosition: 'center',
          maskPosition: 'center' as string,
        }
      }
      return style ?? {}
    }, [maskUrl, style])

    // A mask cuts a border off with the rest, so there the outline is drawn
    // around the shape from outside.
    const outlinesShape = outlined && hasCustomShape

    const avatar = (
      <AvatarHasSrcContext.Provider value={hasSrcRef}>
        <AvatarShapeContext.Provider value={shape}>
          <div
            ref={ref}
            className={cn(
              "relative flex h-10 w-10 shrink-0 overflow-hidden bg-muted",
              !hasCustomShape && "rounded-full",
              outlined && !hasCustomShape && "border-4 border-background",
              outlinesShape ? "size-full" : className
            )}
            style={mergedStyle}
            {...props}
          >
            {children}
          </div>
        </AvatarShapeContext.Provider>
      </AvatarHasSrcContext.Provider>
    )

    return outlinesShape
      ? <div className={cn("shrink-0 p-1", className)} style={shapedAvatarBorderStyle}>{avatar}</div>
      : avatar
  }
)
Avatar.displayName = "Avatar"

export interface AvatarImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  /**
   * The kind 0's imeta entry for this picture (`author.data?.imeta?.picture`):
   * declared fallback hosts, and decryption for an encrypted picture. Ignored
   * unless its `url` is `src`, so it's safe to pass while `src` is being edited.
   */
  imeta?: ImetaEntry
}

/**
 * Renders the <img> immediately with absolute positioning so it covers
 * the fallback. No hidden Image() verification — the browser renders
 * the image progressively as it downloads.
 */
const AvatarImage = React.forwardRef<HTMLImageElement, AvatarImageProps>(
  ({ className, onError, onLoad, src: rawSrc, imeta, ...props }, ref) => {
  const hasSrcRef = React.useContext(AvatarHasSrcContext)
  // A picture uploaded through the app is a content-addressed Blossom URL
  // naming whichever server won the upload race, and the same bytes were
  // mirrored to the others (BUD-04). Walk the profile's declared fallbacks and
  // then those before showing the initial: one server going down must not
  // blank every avatar it happened to win. An encrypted picture shows the
  // initial until it's decrypted. Either restarts when the picture changes.
  const { src, onError: advance, failed } = useProfileImageSource(
    typeof rawSrc === "string" ? rawSrc : undefined,
    imeta,
  )

  const showImage = !failed && !!src

  // Paint a downscaled copy instead of decoding a full-size photo for a
  // small circle. Until it's ready an empty span holds the spot (and is what
  // the viewport observer watches), leaving the Avatar's bg-muted showing. Not
  // an img without a src: Firefox and WebKit draw that as a broken image.
  const { src: displaySrc, ref: thumbnailRef } = useImageThumbnail(showImage ? src : undefined)
  const setRefs = React.useCallback((node: HTMLImageElement | null) => {
    markIfAlreadyLoaded(node)
    thumbnailRef(node)
    if (typeof ref === "function") ref(node)
    else if (ref) ref.current = node
  }, [thumbnailRef, ref])

  // Signal to AvatarFallback synchronously during this render frame
  if (showImage) {
    hasSrcRef.current = true
  }

  if (!showImage) return null

  if (!displaySrc) {
    return <span ref={thumbnailRef} aria-hidden="true" className={cn("absolute inset-0", className)} />
  }

  return (
    <img
      loading="lazy"
      decoding="async"
      {...props}
      src={displaySrc}
      ref={setRefs}
      alt=""
      className={cn("fade-on-load absolute inset-0 h-full w-full object-cover", className)}
      onLoad={(e) => {
        markImageLoaded(e.currentTarget)
        onLoad?.(e)
      }}
      onError={(e) => {
        markImageLoaded(e.currentTarget)
        advance()
        onError?.(e)
      }}
    />
  )
})
AvatarImage.displayName = "AvatarImage"

/**
 * Fallback content (letter initial). Hidden when AvatarImage has a src,
 * so there's no flash of the letter while the image downloads. The
 * Avatar's bg-muted background provides the placeholder color instead.
 */
const AvatarFallback = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => {
  const hasSrcRef = React.useContext(AvatarHasSrcContext)
  const shape = React.useContext(AvatarShapeContext)

  const hasCustomShape = !!shape && isValidAvatarShape(shape)

  // AvatarImage renders before AvatarFallback (DOM order), so hasSrcRef
  // is already set by the time we read it here in the same render frame.
  if (hasSrcRef.current) return null

  return (
    <div
      ref={ref}
      className={cn(
        "flex h-full w-full items-center justify-center",
        !hasCustomShape && "rounded-full",
        className
      )}
      {...props}
    />
  )
})
AvatarFallback.displayName = "AvatarFallback"

export { Avatar, AvatarImage, AvatarFallback }
