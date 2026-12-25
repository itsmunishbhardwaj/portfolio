# Film strip originals

The photos Munish sent for the film strip on the home page, full size and uncropped, numbered in
the order he sent them.

- `NN-<original filename>.jpg` — `NN` is the photo's number, from `01-IMG_6486.jpg` to
  `55-IMG_6893.jpg`. The order on the strip is the `ORDER` list in `js/reel.js`: photo 01 leads, then the
  kinds take turns (cat, white shirt, laughing, black and grey, close up, all black).
- The strip does not use these files. It uses 16:9 crops at `assets/film/NN.webp` (640x360,
  centre-cropped), which are derived from these originals. Keep both: these are the keepers, the
  crops are the build assets.
- All metadata was stripped before committing (EXIF, GPS, camera model, capture time) because this
  repository is public. Pixel data is untouched: these are the same images, minus the metadata.
- 55 photos, one short of the 56 he promised. If the last one arrives it becomes
  `56-<filename>.jpg` here plus `assets/film/56.webp` and `56` added to `ORDER` in
  `js/reel.js`.
- Source: the two photo messages he sent on 13 December 2026. The first had 32 different photos;
  the second had 32 attachments of which 24 were different, and one of those 24 was already the
  last photo of the first send, so 23 were new.
- `assets/film/end.webp` is a larger copy (1600x900) of `01-*.jpg`, the photo that leads the strip. It is
  the last picture before the contact section, where it is shown much bigger. Munish chose it, so do
  not swap it for another photo.
