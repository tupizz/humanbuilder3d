/** What each point of the far person belongs to. A whole number per point; points on a border are there twice. */
export const ZONES = ['skin', 'shirt', 'trousers', 'shoe', 'sole', 'hair', 'forearm', 'shin', 'lips', 'eyes', 'brows'] as const
export type Zone = (typeof ZONES)[number]
export const zoneOf = (name: Zone) => ZONES.indexOf(name)
/** What the person paints: forearm and shin take the colour of the skin or of the cloth, as the game likes. */
export const PAINTS = ['skin', 'shirt', 'trousers', 'shoe', 'sole', 'hair', 'lips', 'eyes', 'brows'] as const
