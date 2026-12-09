// Public CC0 images and credit lines provided by The Cleveland Museum of Art
// Open Access API; the canonical source is kept with every item.
import type { Painting } from "../lib/paintings";

const entries = [
  ["152006", "Rocky, Wooded Landscape with a Dell and Weir", "Thomas Gainsborough", "c. 1782–1783", "1984.59", "Mr. and Mrs. William H. Marlatt Fund", 1166, 893],
  ["151298", "Prater Landscape", "Ferdinand Georg Waldmüller", "c. 1831", "1983.155", "Andrew R. and Martha Holden Jennings Fund", 1106, 893],
  ["171296", "Vale of Kashmir", "Robert S. Duncanson", "1867", "2014.12", "Sundry Purchase Fund", 900, 492],
  ["139454", "Landscape", "Sōami", "early 1500s", "1963.262", "John L. Severance Fund", 764, 893],
  ["147016", "Virgin and Child in a Landscape", "Jan Gossaert; Anonymous Landscape Painter", "1531", "1972.47", "John L. Severance Fund", 778, 893],
] as const;

export const fixturePaintings: Painting[] = entries.map(
  ([id, title, artist, date, accession, creditLine, width, height]) => ({
    id: `cma-${id}`, title, artist, date, creditLine, width, height,
    sourceName: "The Cleveland Museum of Art",
    sourceUrl: `https://clevelandart.org/art/${accession}`,
    license: "CC0",
    imageUrl: `https://openaccess-cdn.clevelandart.org/${accession}/${accession}_web.jpg`,
  }),
);
