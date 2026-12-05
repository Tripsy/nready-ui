---
paths:
  - "src/services/image.service.ts"
  - "src/models/image.model.ts"
  - "src/components/manager-images.component.tsx"
---

# Images

Files are stored, read and removed by **nready-api**, never by this app. `src/services/image.service.ts`
talks to its `image` feature through the proxy:

- `uploadImageFile(file, section, entity_id)` - `POST /images/upload` (multipart). The backend reads
  the format and `properties` from the bytes (JPEG, PNG, GIF, WebP; SVG is refused with 415) and
  answers `{ storage, path, properties }`, which `createImage` then registers as-is.
- `discardImageUpload(path, section)` - only when `createImage` fails after an upload. Deleting an
  image row removes its file on the backend; there is no client-side file removal.
- `showImage({ id, path, storage })` - the `src` to render. Pass the image itself (row or cover
  image), not its path: everything but a CDN-served image goes through the backend file route,
  which needs the id.

The storage backend (`local` / `s3`, `IMAGE_STORAGE`) is an API setting; this app has no AWS access.

## Public vs private sections

- `PUBLIC_IMAGE_SECTIONS` (`src/models/image.model.ts`, mirrored in nready-api's `image.entity.ts`) -
  `product`, `product_variant`, `article` - are what a signed-out visitor sees. On S3, `showImage()`
  renders them from the CloudFront distribution (`NEXT_PUBLIC_IMAGES_CDN_URL`); otherwise they go
  through `/api/proxy/images/:id/file`, which the backend serves without a permission check. Every
  other section needs its entity's `read` permission.
- The file route cannot go through next/image's optimizer (no cookies on its internal fetch, and an
  S3 redirect has no body) - `isOptimizableImageSrc` keeps it raw.
- The production bucket is private; CloudFront reads it through Origin Access Control, and the
  bucket policy grants it the public prefixes only (README, "Deployment"). **A section made
  public needs all three**: both list entries and the bucket-policy prefix, or its URLs answer 403.
- S3 uploads carry `Cache-Control: public, max-age=31536000, immutable` (set by the API) - keys end
  in a fresh uuid, so a key is never rewritten. Replace an image by uploading a new key.
- `NEXT_PUBLIC_IMAGES_CDN_URL` is build-time (client bundle, and `images.remotePatterns` in
  `next.config.ts`), so it is a `--build-arg` of `docker/Dockerfile.prod`.
