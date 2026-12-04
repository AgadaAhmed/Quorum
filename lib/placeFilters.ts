// The map's place filters. `value` is the server key (functions/places.js
// CATEGORY_QUERY); '' is All (eat & drink blended with things to do).
export const PLACE_FILTERS: { label: string; value: string }[] = [
  { label: 'All', value: '' },
  { label: 'Food', value: 'Food' },
  { label: 'Coffee & dessert', value: 'Coffee' },
  { label: 'Drinks', value: 'Drinks' },
  { label: 'Nightlife', value: 'Nightlife' },
  { label: 'Movies', value: 'Movies' },
  { label: 'Arcades', value: 'Arcades' },
  { label: 'Bowling', value: 'Bowling' },
  { label: 'Karaoke', value: 'Karaoke' },
  { label: 'Escape rooms', value: 'EscapeRooms' },
  { label: 'Mini golf', value: 'MiniGolf' },
  { label: 'Go-karts', value: 'GoKarts' },
  { label: 'Laser tag', value: 'LaserTag' },
  { label: 'Paintball', value: 'Paintball' },
  { label: 'Trampoline parks', value: 'Trampoline' },
  { label: 'Ice skating', value: 'IceSkating' },
  { label: 'Comedy', value: 'Comedy' },
  { label: 'Live music', value: 'Music' },
  { label: 'Theatre', value: 'Theatre' },
  { label: 'Museums & art', value: 'Museums' },
  { label: 'Parks & outdoors', value: 'Outdoors' },
  { label: 'Zoos & aquariums', value: 'Animals' },
  { label: 'Theme parks', value: 'ThemeParks' },
  { label: 'Sports', value: 'Sports' },
  { label: 'Study spots', value: 'Study' },
  { label: 'Halal', value: 'Halal' },
  { label: 'Vegan', value: 'Vegan' },
  { label: 'Vegetarian', value: 'Vegetarian' },
];

export const placeFilterLabel = (value: string) => PLACE_FILTERS.find((f) => f.value === value)?.label ?? 'All';
