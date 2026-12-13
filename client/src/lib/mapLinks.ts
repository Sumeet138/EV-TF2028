// Google Maps URLs API links (no key, opens the app or the website). Built from coordinates only.
const ll = (lat: number, lon: number) => encodeURIComponent(`${lat},${lon}`);

export const googleMapsUrl = (lat: number, lon: number) => `https://www.google.com/maps/search/?api=1&query=${ll(lat, lon)}`;
export const streetViewUrl = (lat: number, lon: number) => `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ll(lat, lon)}`;
