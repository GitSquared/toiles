<p align="center"><img src="docs/images/trame.svg" width="56" height="56" alt=""></p>

<h1 align="center">Toiles</h1>

<p align="center">A different painting on your wall every day.</p>

<p align="center">
  <a href="https://toiles.gaby.dev/paintings/nga-199285"><img src="docs/images/sommerspiret.webp" alt="White cliffs above a luminous blue sea, with two small figures looking out from the rocks" width="900"></a>
</p>

<p align="center"><a href="https://toiles.gaby.dev/">Visit Toiles</a> · <a href="https://toiles.gaby.dev/collection">Browse the collection</a></p>

Toiles brings atmospheric paintings from open-access museum collections to your desktop. The website features one painting a day, and the collection keeps growing as the Curator finds new work each week. Each painting has its own page, with the artist, museum, and a link back to the original.

The macOS menu bar app follows the same daily pick in full resolution. Pin a favourite when you want to keep it around. A signed public download is not available yet.

## How it works

- **Gallery.** Next.js serves the collection and a read-only [daily wallpaper feed](https://toiles.gaby.dev/api/wallpaper/v1). The site stores the best verified scan of each work and generates smaller previews on demand.
- **Curator.** A weekly Vercel Workflow checks open-access museum sources and shows candidate images to Gemini. Museum records determine rights and attribution; the model judges the image as a wallpaper. If the model is unavailable, the run fails without publishing.
- **Storage.** A private Vercel Blob store holds the catalog and versioned originals. The catalog retains provenance; museum credentials and personal collections are not needed to browse.

## Run locally

Use Node.js 26:

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Without credentials, the gallery uses a small sample catalog; it may still fetch images from their public museum URLs. No model or storage credentials are needed for local browsing.

Run `npm test` and `npm run typecheck` before submitting changes. See [artwork sources](docs/sources.md) for admission and refresh rules and [operations](docs/operations.md) for the schedule, storage configuration, and maintenance routes.

## License and credits

Toiles source code is licensed under the [MIT License](LICENSE). That license does not apply to third-party artwork or museum marks. Check each painting’s rights statement before reusing its scan. [Museum marks](docs/museum-marks.md) identify sources and do not imply endorsement.

Header artwork: [*View of Sommerspiret, the Cliffs of Møn*, 1846](https://www.nga.gov/artworks/199285-view-sommerspiret-cliffs-mon), Georg Emil Libert. National Gallery of Art, Washington (public domain).

---

###### © 2026 [Gabriel Saillard](https://gaby.dev/)
