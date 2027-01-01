// All lengths are stored in centimeters. Y axis points down (screen convention).

export interface Point {
  x: number
  y: number
}

export type Units = 'metric' | 'imperial'

/** Gypsum board (drop) ceiling styles. */
export type CeilingStyle = 'flat' | 'tray' | 'cove' | 'floating' | 'stepped'

export type FloorFinish = 'ceramic' | 'porcelain' | 'marble' | 'hdf' | 'spc' | 'parquet' | 'carpet' | 'concrete'
export type WallFinish = 'paint' | 'wallpaper' | 'ceramic' | 'porcelain' | 'marble' | 'slats' | 'concrete'
export type Finish = FloorFinish | WallFinish
export type FloorPattern = 'straight' | 'offset' | 'diagonal' | 'herringbone' | 'chevron'
/** How shiny a tile's face is (see model/finishes: GLOSS). */
export type Gloss = 'matte' | 'satin' | 'glossy' | 'polished'

/** What a floor or wall is finished with (see model/finishes). */
export interface Surface {
  finish: Finish
  /** Its color (one of the finish's, or any). */
  color?: string
  /** Tiles: how shiny they are; as the kind of tile usually is if left out (see model/finishes). */
  gloss?: Gloss
  /** A photo of the real thing (one of the project's `images`): one tile or plank, or a repeat of a wallpaper. */
  image?: string
  /** Tile sides, plank width × length, or the repeat of a wallpaper photo (cm). */
  size?: [number, number]
  pattern?: FloorPattern
  /** Turned a quarter: planks (or long tiles) run the other way. */
  turned?: boolean
  /** Herringbone with its planks parallel to the walls (a "straight" herringbone), not at 45° to them. */
  parallel?: boolean
  /** Wallpaper: its design. */
  design?: string
  /** Tiles: more tiles laid among this one (a photo or a color each), for a layout of several (see `cells`). */
  mix?: TileMix[]
  /**
   * Which tile goes where, by its place on the layout's grid ("column,row", see model/tiles): 1 for the first of `mix`,
   * 2 for the next… Tiles not listed are this surface's own.
   */
  cells?: Record<string, number>
}

/** Another tile laid among a surface's own: a photo of it (one of the project's `images`), or a color. */
export interface TileMix {
  image?: string
  color?: string
}

export interface RoomFloor extends Surface {
  finish: FloorFinish
  /**
   * With tiles placed one by one (`cells`): where their layout starts, from the corner it would start at by itself. Left
   * out if that's where it does: there's one where they were placed on a layout running on from another room (see
   * placeTiles in model/divide), so they stay where they were put.
   */
  from?: Point
}

export interface WallSurface extends Surface {
  finish: WallFinish
  /** Tiles or slats only up to this height (cm), painted above; to the ceiling if left out. */
  height?: number
  /** The paint above them. */
  above?: string
  /**
   * Tiles that don't fit the wall's length are cut: at its right end (they start whole at the left, the default), at
   * its left end, or at both ends alike (the tiles centered on the wall). As seen from the room.
   */
  cut?: 'left' | 'right' | 'both'
}

/** The shapes a mirror comes in. */
/** What a piece of joinery's made of (see model/joinery): its kind and which, "wood:#c09466", "stone:galala", "metal:brass"… */
export type Stuff = string

/** How a front or a panel looks (see FACES): slats in one of their looks, flat panels, frames, upholstery, stone, paint. */
export type FaceLook = 'fine' | 'acoustic' | 'battens' | 'fluted' | 'wide' | 'panels' | 'strips' | 'frames' | 'cane' | 'channels' | 'squares' | 'plain' | 'stone' | 'paint'

/** A front or a panel: its look, and what it's made of, how wide its pieces are (cm), laid across, and the metal between them, as usual if left out. */
export interface Face {
  look: FaceLook
  stuff?: Stuff
  size?: number
  across?: boolean
  metal?: string
}

/**
 * Lines of light on wall panelling: on its top or its ledge, washing up; under its top, washing down; upright ones in its
 * face, between its panels or either side of its headboard; round its edges and behind its headboard, on what's behind.
 */
export type PanelLight = 'top' | 'ledge' | 'under' | 'joints' | 'sides' | 'edges' | 'head'

/** A headboard on wall panelling: as usual (see HEAD) where left out. */
export interface PanelHead {
  look: 'channels' | 'squares' | 'plain' | 'wood'
  width?: number
  height?: number
  /** How many channels, or squares across. */
  n?: number
  stuff?: Stuff
}

/** Wall panelling (see model/panelling): what's as usual is left out. */
export interface Panelling {
  /** One flat panel (usual); a thicker lower part with a ledge, a flat one over it; a middle with other sides; or only low. */
  layout?: 'ledge' | 'middle' | 'low'
  /** The look of it all; of its lower part, or its middle. */
  face?: Face
  /** Of its upper part, or its sides (like the rest, if left out). */
  other?: Face
  /** How far those stand out (cm), and how high the lower part is, or how wide the middle. */
  otherOut?: number
  ledge?: number
  middle?: number
  /** What its ledge, its top and its ends are made of. */
  trim?: Stuff
  head?: PanelHead
  /** Where the middle of its headboard (or middle part) is, from the panelling's own (cm). */
  at?: number
  /** With its light on: which lines of it. */
  lights?: PanelLight[]
}

/** What a piece of built-in furniture's made of and how its fronts look, as usual where left out. */
export interface Joinery {
  body?: Stuff
  front?: Face
  top?: Stuff
  handle?: 'none' | 'knob' | 'bar'
  /** Its handles' metal, and its frames' (a METALS id). */
  metal?: string
  base?: 'plinth' | 'legs' | 'floating'
  drawers?: number
  /** A nightstand's table lamp. */
  lamp?: boolean
}

/** A corner dressing table's own choices, as usual where left out (see model/fitted). */
export interface Dressing {
  /** How deep its drawer side and its dressing side are. */
  a?: number
  b?: number
  /** Its inside corner, and how far the curve (or the cut) goes. */
  corner?: 'curve' | 'straight' | 'angle'
  r?: number
  ends?: 'square' | 'round'
  unit?: 'drawers' | 'doors' | 'shelves'
  drawers?: number
  unitW?: number
  /** A slim drawer under its dressing side. */
  slim?: boolean
  /** What holds its dressing side up: a side panel, slim legs, or the wall. */
  hold?: 'panel' | 'legs' | 'wall'
  mirror?:
    | false
    | {
        on?: 'dressing' | 'drawers'
        shape?: MirrorShape
        w?: number
        h?: number
        /** How high its middle is. */
        y?: number
        /** What its frame's made of (a Stuff), or none. */
        frame?: string
        light?: 'none' | 'behind' | 'in' | 'bulbs'
      }
  stool?: 'round' | 'legs' | false
}

/** What a section of a TV unit is: drawers, a door, open, or a door of open slats (for what gets warm). */
export type MediaBay = 'door' | 'drawer' | 'open' | 'vent'

/** A TV unit with a desk: its own choices, as usual where left out (see model/fitted). */
export interface MediaDesk {
  /** How much of its length is desk, at its full depth. */
  desk?: number
  tvDepth?: number
  /** The TV part's own height, lower than the desk (left out: all one level). */
  tvHeight?: number
  /** How the two depths meet, and over how much. */
  join?: 'curve' | 'straight' | 'angle'
  run?: number
  /** How long its cabinets are, and what each section of them is. */
  cab?: number
  sections?: MediaBay[]
  drawers?: number
  drawersW?: number
  pc?: boolean
  pcW?: number
  back?: 'none' | 'low'
  backH?: number
  chair?: boolean
  monitor?: boolean
  keyboard?: boolean
  lamp?: boolean
  lights?: ('back' | 'under' | 'bays')[]
}

/** A bed's own choices, as it's always been where left out. */
export interface BedOptions {
  /** Its own headboard: none, or how it looks. (Left out: as it's always been, or none against panelling that has one.) */
  head?: boolean | { look: 'channels' | 'squares' | 'plain' | 'wood'; height?: number; stuff?: Stuff }
  /** Its frame. */
  frame?: Stuff
  /** One with padded sides (its style): how they look, plain if left out, and how high they come, just under the mattress's top if left out. */
  sides?: { look?: 'channels' | 'squares'; height?: number }
}

/** (`cut`: a rectangle with its corners cut off.) */
export type MirrorShape = 'rect' | 'rounded' | 'cut' | 'round' | 'oval' | 'arch' | 'pill'

/** A photo the user added, to show a real tile, plank or wallpaper. */
export interface ProjectImage {
  id: string
  name: string
  /** Image data URL (scaled down). */
  src: string
  /** Its size in pixels. */
  w: number
  h: number
  /** Its average color, for the plan. */
  tone: string
}

export interface Ceiling {
  style: CeilingStyle
  /** How far the gypsum hangs below the structural ceiling. */
  drop: number
  /** Width of the bulkhead band along the walls (or the gap around a floating panel). */
  band: number
  /** A different band width on some walls (by wall index; null: the usual one), e.g. deeper over a wardrobe. */
  bands?: (number | null)[]
}

/** What a room is for, for designing it (see model/design). */
export type RoomUse =
  | 'living'
  | 'reception'
  | 'kitchen'
  | 'dining'
  | 'master'
  | 'bedroom'
  | 'kids'
  | 'office'
  | 'bathroom'
  | 'ensuite'
  | 'wc'
  | 'hall'
  | 'dressing'
  | 'laundry'
  | 'balcony'

export interface Room {
  id: string
  name: string
  /** What it's for (living room, master bedroom…), when set. */
  use?: RoomUse
  /** Interior outline of the room (straight walls only). */
  points: Point[]
  /** Walls are drawn outside the interior outline. */
  wallThickness: number
  color: string
  ceiling?: Ceiling
  /** The paint on its ceiling: its gypsum board, and the slab where that shows (ceiling white, CEILING_WHITE, if left out). */
  ceilingColor?: string
  /** Walls (edge indices) with a shadow gap: a recessed groove where the wall meets the ceiling. */
  shadowGaps?: number[]
  /** The floor's finish (tiles, planks…); without one, it's plain in the room's color. */
  floor?: RoomFloor
  /** The walls' finish (paint, wallpaper, tiles…) inside the room; without one, they're plain white. */
  walls?: WallSurface
  /** A different finish on some walls (by wall index; null: the room's), e.g. an accent wall or tiles behind a sink. */
  wallFinishes?: (WallSurface | null)[]
  /** At a column built into a wall, shadow gaps go around it (default) or stop at it. */
  gapsAtColumns?: 'wrap' | 'stop'
  /** Walls with a curtain pocket: the gypsum ceiling stops short of them, so curtain tracks hide up in the gap. */
  curtainPockets?: number[]
  /** At a column built into a wall, curtain pockets stop at it (default) or go around it. */
  pocketsAtColumns?: 'wrap' | 'stop'
  /** How wide the curtain pockets are (cm). */
  pocketWidth?: number
  /**
   * Worked out by `ceilingRoom`, not saved: walls where the gypsum ceiling stops short of the wall for its hidden
   * light, and how far.
   */
  hiddenGaps?: number[]
  hiddenGapWidth?: number
  /**
   * Walls (edge indices) that aren't there: along them the room is open to the room next door, one space divided by
   * an invisible line into rooms with their own floors, ceilings and lights. Always matched by an open wall of the
   * room across (see healOpenings).
   */
  openEdges?: number[]
  /**
   * Open walls (edge indices) where the gypsum ceiling stops, each room's its own (with a band along the line, if it
   * has bands). Along the other open walls it runs on into the next room's, as one ceiling.
   */
  ceilingBreaks?: number[]
  /** Along the foot of its walls: as usual there if left out (see model/skirting). */
  skirting?: Skirting
  /** An outdoor space: a railing (or nothing) instead of walls, none where it meets the building. */
  kind?: OutdoorKind
  /** An outdoor space: whether there's a ceiling over it (a balcony has one if left out, a terrace doesn't: see isCovered). */
  covered?: boolean
  railing?: Railing
  /**
   * An outdoor space: the finish of the building's wall as it's seen from there (plain white if left out). Its columns,
   * a masonry railing and the surrounds of the doors and windows in that wall are in its color, unless they've their own.
   */
  outerWall?: WallSurface
  /** Items with the same group id are selected and moved together. */
  groupId?: string
}

/**
 * How skirting's fitted: a board on the wall; level with the wall's face, under a fine shadow line; none, the wall
 * stopping short of the floor over a shadow gap (a metal profile); or nothing at all.
 */
export type SkirtingStyle = 'on' | 'level' | 'gap' | 'none'

export interface Skirting {
  style?: SkirtingStyle
  /** What it's made of: strips of the floor's own finish, a painted board, wood, stone or metal. */
  of?: 'floor' | 'paint' | 'wood' | 'stone' | 'metal'
  /** Painted or wood: its color. */
  color?: string
  /** Stone: which (a worktop's id). */
  top?: string
  /** Metal (and a shadow gap's profile): which (see METALS). */
  metal?: string
  /** How high it is (cm). */
  height?: number
}

/**
 * What the floor in a doorway is: the rooms' floors running on till they meet, with nothing over the joint; a slab
 * across it; or a metal strip where the two floors meet, set in between the tiles or fixed over them.
 */
export type ThresholdKind = 'floor' | 'slab' | 'strip' | 'cover'

export interface Threshold {
  kind: ThresholdKind
  /** A slab: of which stone (or wood), a worktop's id. */
  top?: string
  /** A slab: how far it stands up over the floors (cm); level with them if left out. */
  raise?: number
  /** A strip: which metal (see METALS). */
  metal?: string
  /** One over the tiles: how wide it is (cm), if not 4 (see COVERS in model/thresholds). */
  width?: 1.4 | 2.5
}

export type OutdoorKind = 'balcony' | 'terrace'

export type RailingStyle = 'glass' | 'metal' | 'solid' | 'classic' | 'none'

/** A balcony's railing (see model/railing): what's as usual for its style is left out. */
export interface Railing {
  style: RailingStyle
  /** Height above the balcony floor. */
  height: number
  /** The color (hex) of all of it; glass has none. */
  color?: string
  /** A parapet's or a classic one's: how wide the coping on it is (cm). */
  coping?: number
  /** A classic one's: how wide the posts at its corners, and its ends against the house, are (cm; 0: none). */
  posts?: number
  /** A classic one's: wrought-iron scrolls in the middle of its long runs. */
  scrolls?: boolean
}

/** What's round a door or window on the outside of the building (see model/surround): what's as usual is left out. */
export interface Surround {
  /** Its pilasters: how wide they are, and how far they stand out from the wall (cm). */
  width?: number
  out?: number
  fluted?: boolean
  /** The head over it: with a cornice on top, unless this is false. */
  cornice?: false
  /** Its color (hex). */
  color?: string
}

/** Where a room's hidden LED strip runs. */
export interface CoveSettings {
  /** In a tray or stepped ceiling: along the walls (default) or on the inner edge of the band, lighting the raised middle. */
  at?: 'walls' | 'inner'
  /** Walls (edge indices) left without light. */
  off?: number[]
  /** At a column built into a wall: go around it (default) or stop at it. */
  columns?: 'wrap' | 'stop'
  /** Along the walls of a gypsum ceiling: how wide the gap between the gypsum and the wall it's in (cm). */
  gap?: number
}

export type LightColor = 'warm' | 'white' | 'cool'

export interface LightSettings {
  /** Warm, white or cool: roughly its color temperature (kept in step with `kelvin`, for older plans and the plan view). */
  color: LightColor
  /** Its color temperature in kelvin (2200 – 6500), when chosen; otherwise that of `color`. */
  kelvin?: number
  /** 0.1 – 1 */
  brightness: number
}

/** What about a spotlight isn't as usual for its kind (see model/spots). */
export interface SpotOptions {
  /** How many lamps it has in one frame: two or three in a row, or four in a square; a linear one's cells. */
  lamps?: number
  /** Square, or a square frame with round lamps in it; round if left out. */
  shape?: 'square' | 'framed'
  /** A slim frame, or none: plastered in. */
  rim?: 'slim' | 'none'
  /** What color it is inside, round its lamp (hex). */
  inside?: string
  /** How wide its light spreads (degrees). */
  beam?: number
  /** An adjustable one: how far it's tilted to its front (degrees). */
  tilt?: number
}

/** A module clipped into a magnetic track. */
export interface TrackModule {
  id: string
  /**
   * A spot; a linear floodlight; a grille of small spots; a folding spot (a linear head on a hinge, tilted); a wall
   * washer (lighting the wall beside it); or a pendant hung from the track.
   */
  kind: 'spot' | 'linear' | 'grille' | 'folding' | 'washer' | 'pendant'
  /** Center position along the track, from its left end (cm). */
  offset: number
}

/** A user-placed dimension line between two points. */
export interface Dimension {
  id: string
  groupId?: string
  a: Point
  b: Point
  /** Distance of the dimension line from a–b, to the left of a→b (cm). */
  offset: number
}

/** Attachment of a door/window to a room wall. */
export interface WallAttachment {
  roomId: string
  /** Edge index: points[edge] -> points[edge + 1]. */
  edge: number
  /** Distance of the symbol center from the edge start, along the edge. */
  offset: number
}

export interface PlanSymbol {
  id: string
  type: string
  groupId?: string
  /** For a room's hidden LED strip: where it runs. */
  cove?: CoveSettings
  /** Center position (ignored while attached to a wall). */
  x: number
  y: number
  width: number
  depth: number
  height: number
  /** Degrees, clockwise. */
  rotation: number
  flipX: boolean
  flipY: boolean
  label?: string
  wall?: WallAttachment
  /** Height of the bottom of the symbol above the floor (e.g. window sill, pendant lamp). */
  elevation?: number
  /** Light fixtures: color and brightness. */
  light?: LightSettings
  /** Switches: ids of the lights they control. */
  controls?: string[]
  /** Cove / hidden lights: the room whose ceiling they run around. */
  room?: string
  /** Showers: a fixed glass panel with an open way in beside it (a walk-in), instead of a door. */
  walkIn?: boolean
  /**
   * Showers: their fixed glass stands on a half wall of their own this high (cm, under its stone shelf), not down to the
   * floor: a walk-in's panel, a hinged door's fixed pane and the glass on their other sides.
   */
  halfWall?: number
  /**
   * Showers: how long the fixed part of the side with their way in is (cm): a walk-in's panel or the fixed pane beside
   * the door, and the half wall under it if there's one. As usual if left out.
   */
  fixedLength?: number
  /**
   * Showers: the fixed part of the side with their way in (the half wall, if there's one) starts at that side's other
   * end: its end in their own frame, not its start.
   */
  fixedAtEnd?: boolean
  /** Showers: how wide their door (or open way in) is (cm), past the fixed part; the rest of that side if left out. */
  doorWidth?: number
  /** Showers with a hinged door: it opens into the shower (out of it if left out). */
  swingIn?: boolean
  /** Showers with a hinged door: it's hinged at its far end, not on the fixed glass beside it. */
  hingeFar?: boolean
  /** Showers: their glass up to the ceiling (their door as tall as they're made, fixed glass over it), not `height` tall. */
  glassToCeiling?: boolean
  /** Walk-in showers: a bar holding their glass panel, from its free top corner across to the wall or up to the ceiling. */
  brace?: 'wall' | 'ceiling'
  /**
   * Windows: two sashes hinged at opposite sides close on each other, with no post between them. (`swingIn`: their sashes
   * hinged at a side open into the room, not out of it.) See model/windows.
   */
  meet?: boolean
  /** Windows: an extractor fan in the pane at this end (as seen from inside), which doesn't open; and frosted glass. */
  fan?: 'left' | 'right'
  /** That fan: screwed on in place of the glass, not clamped in it; and its size, by its blades (cm). As usual if left out: see model/fans. */
  fanOf?: { kind?: 'square'; size?: 15 | 20 | 25 | 30 }
  frosted?: boolean
  /**
   * Windows: divided in height by a rail, how high its middle is above the window's bottom (cm; half way up if left out).
   * Under it one sash as wide as the window, tilting in at its top unless it's `fixed`; over it the panes, one with the
   * fan, or (`upper`) one fixed pane as wide as the window, beside a fan if there's one. See model/windows.
   */
  divided?: { rail?: number; lower?: 'fixed'; upper?: 'fixed' }
  /** Showers with their corner cut off: how much of it, along their width and their depth (cm). As usual if left out. See cutOf in model/shower. */
  cut?: { width?: number; depth?: number }
  /** Showers and wardrobes: hinged or sliding doors (each has its default). */
  doors?: 'hinged' | 'sliding'
  /** Wardrobes and cabinets: glass doors. */
  glass?: boolean
  /** Cabinets (display cabinet, sideboard, coffee corner): LED lighting inside, set like a light (`light`). */
  led?: boolean
  /** A style of an item that comes in several (pendant lights: see PENDANT_STYLES). */
  style?: string
  /** Curtains and blinds: the fabric (sheer, curtain or blackout; a blind's screen or blackout). */
  fabric?: 'sheer' | 'curtain' | 'blackout' | 'screen'
  /** Curtains: a sheer layer behind (older plans; now in `layers`). */
  sheer?: boolean
  /** Curtains: which layers hang on the track, any of sheer, blackout and curtain. */
  layers?: ('sheer' | 'curtain' | 'blackout')[]
  /** Curtains and blinds: how far open (0 closed … 1 drawn back, or a blind rolled up). */
  open?: number
  /** Curtains: which way they open, to both sides (two panels) or to one side (one panel across). */
  openSide?: 'both' | 'left' | 'right'
  /** Showers: the sides with glass (front, back, left, right); left out, the sides not against a wall. */
  screens?: ('front' | 'back' | 'left' | 'right')[]
  /**
   * Showers: where the head is. On a wall side, `at` along it (0 … 1, left to right or back to front in the shower's
   * own frame); or from the ceiling (a rain shower), `x` and `y` over it (0 … 1, left to right and back to front; over
   * the middle if left out). By default on the first wall, in its middle.
   */
  showerHead?: { side: 'front' | 'back' | 'left' | 'right' | 'ceiling'; at?: number; x?: number; y?: number }
  /**
   * Showers with a head from the ceiling: how far it hangs down from the ceiling (cm), on its arm to the top of its face
   * (see model/shower: rainDrop). If left out, its face is just under the top of the glass.
   */
  headDrop?: number
  /** Showers: the shape of their head (round if left out). */
  headShape?: 'square' | 'rectangle' | 'classic'
  /**
   * Showers: where their mixer has been put, on a wall side, `at` along it (as the head's, as seen on the plan). Under
   * the head if left out (or on a side that's glass); with the head from the ceiling, on its first wall, in the middle.
   */
  mixerAt?: { side: 'front' | 'back' | 'left' | 'right'; at: number }
  /** Showers: body jets on the wall their mixer's on, in a column of three or two columns. */
  jets?: 3 | 6
  /**
   * Showers: where their body jets have been put, on a wall side, `at` along it (as the head's, as seen on the plan):
   * the column, or the middle of the two. Beside the mixer if left out (or on a side that's glass).
   */
  jetsAt?: { side: 'front' | 'back' | 'left' | 'right'; at: number }
  /** Showers: a hand shower on a hose, on a slide rail or a holder on the wall, beside the mixer. */
  handShower?: 'rail' | 'holder'
  /** Showers: where their hand shower has been put, on a wall side (as jetsAt). Beside the mixer if left out. */
  handAt?: { side: 'front' | 'back' | 'left' | 'right'; at: number }
  /** Toilets: hung on the wall with its tank concealed behind it, rather than standing on the floor with its own. */
  mount?: 'wall'
  /**
   * A wall-hung toilet's concealed tank: in a box in front of the wall, half height with a shelf on top (the
   * default) or up to the ceiling, or inside the wall itself (nothing stands out, only its flush plate shows).
   */
  tankBox?: 'ledge' | 'full' | 'none'
  /** Walls standing on their own: lower than the ceiling, `height` tall (up to the ceiling, as the floor's walls are, if left out). */
  partial?: boolean
  /** Walls standing on their own, lower than the ceiling: glass from their top up to it. */
  glassTop?: boolean
  /**
   * Beams: finished like the walls of their room (tiles where they're tiled) or plain like the ceiling. Left out, like
   * the walls where those are tiled as high as the beam hangs, else like the ceiling (see beamFinish).
   */
  clad?: 'walls' | 'ceiling'
  /** A wall-hung toilet's tank box: how far it comes out from the wall (cm; TANK_BOX if left out). */
  tankDepth?: number
  /** Toilets with a concealed tank: the pan stands on the floor against the wall or box (back to wall), not hung. */
  panOnFloor?: boolean
  /** A wall-hung toilet's tank box, a ledge: how high it comes up, under its shelf (cm; LEDGE_HEIGHT if left out). */
  tankHeight?: number
  /**
   * A wall-hung toilet (its tank on a ledge or in the wall): a cabinet on the wall over it, its bottom `bottom` above the
   * floor, `height` tall or up to the ceiling; `width` wide (as wide as the toilet if left out) and `depth` deep (as its
   * box, if left out); an open shelf in its bottom, lit from above while `led` is on (see toiletCabinet); mirrors on its
   * doors (a mirror cabinet); in a finish.
   */
  toiletCabinet?: { bottom: number; height: number; toCeiling?: boolean; width?: number; depth?: number; shelf?: boolean; mirror?: boolean; color?: string }
  /** Shower benches (built-in or across a corner): held on the wall, clear of the floor. */
  floating?: boolean
  /** Frame / trim color (hex) for items that come in several finishes: spots, tracks, aluminium doors. */
  frame?: string
  /** Wooden doors: their frame's color (hex), where it isn't the door's own finish (see doorCasing). */
  casing?: string
  /** Magnetic tracks: the modules clipped into them. */
  modules?: TrackModule[]
  /** Spotlights: what about them isn't as usual (see model/spots). Their kind's their `style`. */
  spot?: SpotOptions
  /** Magnetic tracks: a slim (15 mm) or wide (35 mm) profile, not the usual 20 mm (see TRACK_PROFILES). */
  trackProfile?: 'slim' | 'wide'
  /** Dressing tables and kitchen islands: with their stool(s) (unless false). */
  stool?: boolean
  /** Kept as it is when rooms are designed (see model/design). */
  keep?: boolean
  /** Kitchen units, islands, a vanity's stone top, a niche's stone sill: the worktop (one of WORKTOPS). */
  top?: string
  /** Kitchen islands: a hob or a sink in the top (a plain worktop if left out). */
  islandTop?: 'hob' | 'sink'
  /** Oven towers: an oven alone or two ovens (an oven and a microwave if left out). */
  appliances?: 'oven' | 'two-ovens'
  /** Kitchen sinks: two equal bowls side by side, where they fit (one if left out; see model/kitchen). */
  bowls?: 2
  /** Stoves: a gas hob (electric glass if left out). */
  hob?: 'gas'
  /** Stoves: drawers under the hob, its oven being elsewhere (an oven if left out). */
  underHob?: 'drawers'
  /** Fridges: a water and ice dispenser in the left door (or the only one). */
  dispenser?: boolean
  /** Base units: a narrow pull-out, one tall front with wire shelves behind it (cupboards if left out). */
  pullOut?: boolean
  /**
   * Upper cabinets: up to the ceiling from where they're hung; washer cabinets, from the floor. Under a gypsum ceiling,
   * box or beam over them (their `height` kept for when they're not).
   */
  toCeiling?: boolean
  /**
   * Upper cabinets: a cabinet up at the ceiling, over the upper cabinet (from its top up to the ceiling) or there alone,
   * `height` tall, no upper cabinet under it (see upperCabinets).
   */
  ceilingCabinet?: 'over' | 'only'
  /** Doors sliding on the wall or into it (barn, concealed track, pocket): two leaves parting to each side (one if left out). */
  leaves?: 2
  /**
   * Washer cabinets' shape is their `style`: a tall unit (left out), the machines one over the other at its bottom; two
   * side by side (`side`) under one long cupboard; or the machines' column beside a tall cupboard (`cupboard`).
   * Washer cabinets: a dryer stacked on the washing machine (beside it, side by side).
   */
  dryer?: boolean
  /** Washer cabinets: the machines in an open bay, no doors over them. */
  openBay?: boolean
  /** Washer cabinets: the machines raised on a pull-out drawer, for loading them standing. */
  raised?: boolean
  /** Washer cabinets: louvred doors, letting the air through. */
  louvred?: boolean
  /** Towel rails: with a towel on them (unless false). Bathroom shelf cabinets: towels and bottles on their shelves (unless false). */
  towel?: boolean
  /** Bathroom vanities: a towel rail on one of their sides, or along their front, with a towel on it unless that's false (see vanityRail). */
  towelRail?: { on: 'left' | 'right' | 'front'; towel?: false }
  /**
   * Gas water heaters: their flue goes up through the ceiling, or along to the wall on their left or right (as you face
   * them, unmirrored) and out through that, not back through the wall behind them (see model/heater).
   */
  flue?: 'ceiling' | 'left' | 'right'
  /**
   * Shower niches: a glass shelf across the middle. Walls standing on their own, lower than the ceiling: a stone shelf
   * on top, as a wall-hung toilet's box has (as high as its, at half height). Alcove niches: a glass shelf in each.
   * Washer cabinets: an open shelf over the machines, under the cupboard.
   */
  shelf?: boolean
  /** Alcove niches: two or three niches, one over another (one if left out). */
  stack?: 2 | 3
  /**
   * Alcove niches: just a slab under and over each (and between them), the space below and above left open (for a
   * shower seat, say), not built up from the floor to the ceiling.
   */
  onlyNiches?: boolean
  /** Niches: a stone sill, a little proud of the wall (a shower niche's has one unless this is false). */
  stoneSill?: boolean
  /** Bathroom vanities: one sink (default) or two. */
  sinks?: number
  /** Bathroom vanities: standing on the floor rather than hung on the wall. */
  onFloor?: boolean
  /** Bathroom vanities: what's above them, a mirror cabinet (default), a mirror or nothing. */
  mirror?: 'cabinet' | 'plain' | 'none'
  /**
   * Bathroom vanities: their basins, built into a ceramic top (if left out), bowls on a stone top, or under one; or, built
   * in and tiled, a basin of the same tiles sunk into its top (also tiled), no stone (see vanityBasin).
   */
  basin?: 'vessel' | 'undermount' | 'tiled'
  /** Bathroom vanities: rectangular basins (oval if left out); a tiled one's is always rectangular. */
  sinkShape?: 'rect'
  /** Bathroom vanities with a tiled basin: two faucets over a trough across it (one if left out). */
  faucets?: 2
  /** Bathroom vanities: their faucets built into the wall behind, each spout out over its basin (on the top if left out). */
  faucetOn?: 'wall'
  /**
   * Bathroom vanities built in and tiled by choosing a tiled basin: the style they had ('' the usual one), to go back to
   * with another basin (see chooseBasin).
   */
  styleBefore?: string
  /** Bathroom vanities with one sink: it's to the left or right (as seen from the front), else in the middle. */
  sinkAt?: 'left' | 'right'
  /** Bathroom vanities: a washing machine under the top at this end (as seen from the front). */
  washer?: 'left' | 'right'
  /** A vanity's mirror, and one hung by itself: its shape (a rectangle if left out). */
  mirrorShape?: MirrorShape
  /** A vanity's mirror, and one hung by itself: a frame round it (frameless if left out). */
  mirrorFrame?: 'black' | 'brass' | 'wood' | 'white'
  /**
   * A vanity's mirror light (with `led`): behind it (a halo on the wall), in its glass (a glowing band), or a bar over it;
   * under a mirror cabinet, or behind it. Behind a mirror, under a cabinet, if left out; `none`: only the light under the
   * vanity itself (`underLight`) is on. A mirror hung by itself: behind it (if left out), or in its glass, along its edge.
   */
  mirrorLight?: 'back' | 'front' | 'bar' | 'under' | 'none'
  /** Bathroom vanities (with `led`): an LED strip under the unit, washing the floor and the wall below it. */
  underLight?: boolean
  /**
   * A vanity's mirror: bigger (wider and taller), tall (coming down nearer the top, up to about a door's height), or up
   * to the ceiling from there (as wide as the vanity).
   */
  mirrorSize?: 'big' | 'tall' | 'ceiling'
  /** A vanity's mirror (each of them) or mirror cabinet: how wide it is (cm), by itself if left out. */
  mirrorWidth?: number
  /**
   * A vanity's mirror or mirror cabinet: how far it's been moved along the wall from where it goes by itself, over the
   * sink (cm, to the right as seen from the front), as far as the vanity's ends (see mirrorsOver).
   */
  mirrorShift?: number
  /** What faucets, shower fittings, towel rails and so on are made of: chrome if left out (see model/fittings). */
  fittings?: 'black' | 'steel' | 'brass'
  /**
   * Doors: wood slats round them on the wall, `width` beside them each side and over them up to the ceiling (or only
   * over them, `width` past them; only beside them; or over the whole wall, round what's in it); on the face of the wall
   * in the room they're in (`side` left out), the other room's, or both; their wood (a slats color); how they look (on a
   * dark felt if left out; open battens, fluted, wide or fine: see SLAT_LOOKS). Or, only over a wooden door, a plain panel
   * in the door's own finish instead of slats (`plain`: see panelOver).
   */
  slats?: { width: number; side?: 'other' | 'both'; color?: string; style?: 'over' | 'beside' | 'wall'; look?: 'battens' | 'fluted' | 'wide' | 'fine' | 'plain' }
  /** Doors, openings and windows in an outside wall: pilasters and a head round them on its outer face (see model/surround). */
  surround?: Surround
  /** Built-in furniture: what it's made of and how its fronts look (see model/joinery). */
  joinery?: Joinery
  /** A corner dressing table's, and a TV unit with a desk's, own choices (see model/fitted). */
  dressing?: Dressing
  media?: MediaDesk
  /** Beds: their headboard and frame (see model/bedside). */
  bed?: BedOptions
  /** Wall panelling: how it's laid out, how it looks, its headboard and its lines of light (see model/panelling). */
  panel?: Panelling
  /** Doors, openings and windows down to the floor: the floor in them, as usual there if left out (see model/thresholds). */
  threshold?: Threshold
  /** Kitchen upper cabinets: glass doors or open shelves instead of solid doors. */
  fronts?: 'glass' | 'open'
  /**
   * Kitchen upper cabinets: an L into a corner of the room, as the corner base unit is: `width` along the wall at its back
   * and `depth` along the one at its side (its left, or right flipped), each side UPPER_ARM deep.
   */
  corner?: boolean
  /** People: standing (default), sitting or lying down (see model/people). */
  pose?: 'stand' | 'sit' | 'lie'
}

/** A reference drawing shown behind the plan for tracing (not exported). */
export interface Underlay {
  /** Image data URL. */
  src: string
  /** Top-left corner and size in cm. */
  x: number
  y: number
  width: number
  height: number
  opacity: number
  visible: boolean
  /** Degrees, clockwise about the image's center (squares up a photo taken at a slight angle). */
  rotation?: number
}

export interface Floor {
  id: string
  name: string
  /** Wall height, used for 3D. */
  height: number
  rooms: Room[]
  symbols: PlanSymbol[]
  dimensions?: Dimension[]
  underlay?: Underlay
  /** Camera spots saved in 3D. */
  views?: SavedView[]
}

/** A 3D camera spot saved by the user: plan position (cm) and height above this floor's level. */
export interface SavedView {
  id: string
  groupId?: string
  name: string
  eye: { x: number; y: number; h: number }
  /** A point the camera looks at. */
  look: { x: number; y: number; h: number }
}

export interface Project {
  id: string
  /** The version of the format it was saved in (none: from before there were versions). See model/migrate. */
  schemaVersion?: number
  name: string
  units: Units
  defaultWallThickness: number
  floors: Floor[]
  /** Photos of real tiles and wallpapers, used as finishes. */
  images?: ProjectImage[]
  /** Colors kept to use again on any floor or wall in the plan (hex), as they were added. */
  palette?: string[]
  /** Its switches have been named after their rooms (older plans' are, once, when opened: see model/switches). */
  switchNames?: 'room'
  /** A plan someone else owns, opened because it's shared (never saved to the cloud with the plan). */
  access?: ProjectAccess
  createdAt: number
  updatedAt: number
}

/** Someone else's plan opened through sharing: whose it is, and what this user may do with it. */
export interface ProjectAccess {
  /** The owner's account id. */
  owner: string
  ownerEmail?: string
  role: 'viewer' | 'editor'
  /** Opened with its view link (the link's key) rather than shared with this user by email. */
  key?: string
}

export interface Pose {
  x: number
  y: number
  rotation: number
}

export type Selection =
  /** A room; with a corner picked (`vertex`, and any others with it in `vertices`), or one of its walls (`edge`). */
  | { kind: 'room'; id: string; vertex?: number; vertices?: number[]; edge?: number }
  | { kind: 'symbol'; id: string }
  | { kind: 'dimension'; id: string }
  | { kind: 'view'; id: string }
  | { kind: 'multi'; items: ItemRef[] }

export type ItemKind = 'room' | 'symbol' | 'dimension' | 'view'

/** One thing on a floor, for selecting several at once. */
export interface ItemRef {
  kind: ItemKind
  id: string
}

export type Tool = 'select' | 'area' | 'room' | 'rect' | 'balcony' | 'terrace' | 'pan' | 'dimension' | 'wire' | 'divide' | 'partition'

/** What the 2D plan emphasizes: furniture layout, or the ceiling & lighting plan. */
export type PlanLayer = 'plan' | 'lighting'

export interface View {
  panX: number
  panY: number
  zoom: number
}
