export type PresentationPartner = {
  label: string;
  src: string;
  alt: string;
  width: number;
  height: number;
};

/**
 * The partner mark shown while presenting standings in a hall.
 *
 * Keyed by contest title on purpose: the console is a product used for any
 * contest, so one event's partner must never appear on somebody else's board.
 */
export function presentationPartner(
  contestTitle: string | null | undefined,
): PresentationPartner | null {
  if (!contestTitle || !/ascent/i.test(contestTitle)) return null;
  return {
    label: "Gold Partner",
    src: "/partners/jane-street.png",
    alt: "Jane Street",
    width: 1200,
    height: 339,
  };
}
