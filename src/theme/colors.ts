/**
 * Share cards — fixed art direction, the same in both themes (a card shared
 * from dark mode must look like one shared from light mode).
 */
export const share = {
  /** Fixed print palettes: exported cards never depend on the app's theme. */
  night: { bg: '#101C18', text: '#F4F5EA', muted: '#AEBFB5', faint: '#35453D', accent: '#C5F5A6', panel: '#C5F5A6', ink: '#14251B', panelMuted: '#40583E' },
  route: ['#14251B', '#14251B', '#14251B'],
  paper: { bg: '#F4F1E8', ink: '#20271F', muted: '#62685E', faint: '#D4D7CB', accent: '#316844', routeA: '#316844', routeB: '#316844' },
  receipt: { paper: '#F4F1E8', ink: '#20271F', muted: '#62685E', rule: '#CCD1C4' },
  photo: { scrim: 'rgba(6,16,11,0.94)', clear: 'rgba(6,16,11,0)', text: '#FFFFFF', muted: '#E0E7DD', placeholderA: '#344D3C', placeholderB: '#101C18' },
  sticker: { text: '#FFFFFF', muted: '#FFFFFF', shadow: 'rgba(0,0,0,0.6)', checkA: '#35473D', checkB: '#2A3A31' },
  /** Hand-drawn cards (Doodle · Notebook · Scrapbook · Log · Photo · Cutout) and remote designs. */
  sketch: {
    paper: '#F7F3E8', ink: '#282D29', muted: '#667064', mint: '#BCE8C8', green: '#31714C', yellow: '#F7DE8D', line: '#D5D8CC',
    desk: '#E8ECDD', tape: '#F4DFA6', tapeEdge: '#D5D8CA', rule: '#C8D0BF', barMuted: '#94BBA0',
    ground: '#A8C9B0', speedLines: '#628E70', notebookLine: '#D8E0D3', notebookMargin: '#E8C6B8',
    white: '#FFFFFF', photoMuted: '#E3E9DC', photoRule: '#697A6E', shadow: '#000000',
  },
} as const;

/** The picture on a post, one tone per kind (same in both themes, like `hero`): green moves, teal rides, charcoal lifts. */
const feed = {
  stride: { from: '#248463', to: '#092821', accent: '#B5FF9D' },
  ride: { from: '#176F89', to: '#082235', accent: '#91F0FF' },
  workout: { from: '#314841', to: '#14201D', accent: '#A2EDC2' },
  text: '#F7FBFF', muted: 'rgba(247,251,255,0.76)', line: 'rgba(255,255,255,0.12)', chip: 'rgba(255,255,255,0.14)',
  /** Over the gym photo, so the words on it stay readable. */
  photo: { side: ['rgba(5,12,11,0.76)', 'rgba(5,12,11,0.18)'], foot: 'rgba(6,15,13,0.96)' }, textShadow: 'rgba(0,0,0,0.4)',
} as const;

export const colors = {
  dark: {
    background: '#0A0A0A',
    surface: '#141414',
    card: '#1B1B1B',
    border: '#2A2A2A',
    /** Off track of a Switch: border is too faint against a card. */
    switchTrack: '#3A3A3C',
    text: '#F5F5F5',
    mutedText: '#A1A1AA',
    primary: '#5fc793',
    primaryText: '#0C0C0C',
    /** Green for text and icons on the page background (primary is too light on white). */
    accent: '#5fc793',
    /** Green-tinted surface, e.g. the coach card. */
    accentSoft: '#14231C',
    nav: {
      surface: '#1B1B1B', edge: '#303030', shadow: '#000000',
      inactive: '#A1A1AA', iconFill: '#292929', active: '#5FC793', activeFill: '#20382B',
      coachFill: '#353535', coachLens: '#282828',
    },
    /** Route colour by speed, slow → fast (Roam replay). */
    routeRamp: ['#4F7CFF', '#22C3D6', '#5fc793', '#F2C94C', '#FF7A45'],
    destructive: '#EF4444',
    success: '#22C55E',
    warning: '#F59E0B',
    /** Body-part tones for the Workouts tab: fg = icon/text, bg = soft tile. */
    parts: {
      chest: { fg: '#4FD1C5', bg: '#0F2A2C' },
      back: { fg: '#8AAEFF', bg: '#151D35' },
      legs: { fg: '#B9A0FF', bg: '#1F1631' },
      shoulders: { fg: '#F2C94C', bg: '#2A2410' },
      arms: { fg: '#FF9466', bg: '#2B1A11' },
      core: { fg: '#5fc793', bg: '#14231C' },
      cardio: { fg: '#FF7A95', bg: '#2E121A' },
    },
    /** Diet: macro colours (differ in lightness too), veg marks, meal-slot tiles. */
    diet: {
      protein: '#5fc793', carbs: '#8AAEFF', fat: '#F2C94C', track: '#262626',
      veg: '#4ADE80', nonVeg: '#FB923C', over: '#F59E0B', water: '#8AAEFF',
      hero: '#102419', plate: '#141414',
      slots: {
        breakfast: { fg: '#F2C94C', bg: '#2A2410' },
        lunch: { fg: '#5fc793', bg: '#14231C' },
        snack: { fg: '#FF7A95', bg: '#2E121A' },
        dinner: { fg: '#8AAEFF', bg: '#151D35' },
      },
    },
    /** Deep-green hero card (same feel in both themes). */
    hero: { from: '#1A6140', to: '#08180F', text: '#F2FBF6', muted: 'rgba(242,251,246,0.76)', accent: '#B8F0D3', line: 'rgba(255,255,255,0.12)' },
    gold: { from: '#FFE7A3', to: '#F2B705', text: '#5A3B00' },
    /** Progress tab: lifting vs Roam series, records, and the activity calendar (rest → big day). */
    // Mint: Roam/brand. Blue: strength comparisons. Gold: achievements.
    progress: {
      lift: '#8AAEFF', roam: '#5fc793', roamSoft: '#14231C', liftSoft: '#151D35',
      record: '#F2C14E', recordSoft: 'rgba(242,193,78,0.14)', empty: '#262626',
      heat: ['#1B1F1C', '#24503A', '#2F7A52', '#7FE0AE'], heatInk: ['#A1A1AA', '#F5F5F5', '#F5F5F5', '#0C0C0C'],
    },
    /** Daily goal rings: Roam distance, calories burned, steps. */
    goals: { distance: '#5fc793', burn: '#F2C14E', steps: '#8AAEFF', track: '#262626' },
    share,
    feed,
  },
  light: {
    background: '#F7F7F8',
    surface: '#FFFFFF',
    card: '#FFFFFF',
    border: '#E4E4E7',
    switchTrack: '#C7C7CC',
    text: '#111111',
    mutedText: '#52525B',
    primary: '#5fc793',
    primaryText: '#111111',
    accent: '#23734A',
    accentSoft: '#E5F2EA',
    nav: {
      surface: '#FFFFFF', edge: '#E4E4E7', shadow: '#000000',
      inactive: '#62626B', iconFill: '#F1F1F3', active: '#23734A', activeFill: '#E5F2EA',
      coachFill: '#E4E4E7', coachLens: '#F1F1F3',
    },
    routeRamp: ['#2F5BEA', '#0E9FB5', '#2E9E68', '#E0A800', '#F0582A'],
    destructive: '#DC2626',
    success: '#16A34A',
    warning: '#D97706',
    parts: {
      chest: { fg: '#0E7C86', bg: '#DCF1F2' },
      back: { fg: '#2F5BEA', bg: '#E4EBFD' },
      legs: { fg: '#7C3AED', bg: '#EEE7FD' },
      shoulders: { fg: '#A35E00', bg: '#FBEFD8' },
      arms: { fg: '#C2410C', bg: '#FDE8DC' },
      core: { fg: '#23734A', bg: '#E2F2E8' },
      cardio: { fg: '#BE123C', bg: '#FDE4EA' },
    },
    diet: {
      protein: '#23734A', carbs: '#2F5BEA', fat: '#A35E00', track: '#E9E9EC',
      veg: '#15803D', nonVeg: '#9A3412', over: '#B45309', water: '#2F5BEA',
      hero: '#DDEFE3', plate: '#FFFFFF',
      slots: {
        breakfast: { fg: '#A35E00', bg: '#FFF1DA' },
        lunch: { fg: '#23734A', bg: '#E3F3EA' },
        snack: { fg: '#BE123C', bg: '#FDE4EA' },
        dinner: { fg: '#2F5BEA', bg: '#E4EBFD' },
      },
    },
    hero: { from: '#1E6E47', to: '#0B3522', text: '#F2FBF6', muted: 'rgba(242,251,246,0.76)', accent: '#B8F0D3', line: 'rgba(255,255,255,0.12)' },
    gold: { from: '#FFE7A3', to: '#F2B705', text: '#5A3B00' },
    // Mint: Roam/brand. Blue: strength comparisons. Gold: achievements.
    progress: {
      lift: '#2F5BEA', roam: '#23734A', roamSoft: '#E5F2EA', liftSoft: '#E8EDFF',
      record: '#A36A00', recordSoft: 'rgba(242,183,5,0.16)', empty: '#E4E4E7',
      heat: ['#ECEDEE', '#BFE5CF', '#5FB98A', '#1E6E47'], heatInk: ['#52525B', '#103724', '#0B2A1A', '#F2FBF6'],
    },
    goals: { distance: '#23734A', burn: '#A36A00', steps: '#2F5BEA', track: '#E9E9EC' },
    share,
    feed,
  },
} as const;

export type ThemeMode = keyof typeof colors;
