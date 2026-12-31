export const LANE_X = [-2.15, 0, 2.15] as const
export const LANE_WIDTH = 2.15

/** ~19% slower than the previous 16.5 start so early lanes and turns stay readable. */
export const START_SPEED = 13.4
export const MAX_SPEED = 27.5
/** Flatter distance curve: ~500m still near the old start pace instead of racing ahead. */
export const SPEED_PER_METER = 0.0046

export const JUMP_VELOCITY = 9.4
export const GRAVITY = 26
export const SLIDE_DURATION = 0.62
export const LANE_LERP = 14

/** One loop: 蛇山, then 户部巷 / 江汉路, then 武汉长江大桥. */
export const STREET_START = 480
export const BRIDGE_START = 900
export const BRIDGE_END = 1080
export const CYCLE = BRIDGE_END
export const TOAST_END = BRIDGE_START + 36

export const SPAWN_AHEAD = 92
export const DESPAWN_BEHIND = 28

/** Seconds of running before a corner during which turn input is accepted. */
export const TURN_WINDOW_SECONDS = 1.8
export const TURN_WINDOW_MIN = 32
export const TURN_WINDOW_MAX = 40
/** Seconds the runner waits at the corner for late input before the turn counts as missed. */
export const TURN_GRACE = 0.8
/** Obstacle-free stretches around each corner. */
export const TURN_CLEAR_BEFORE = TURN_WINDOW_MAX + 8
export const TURN_CLEAR_AFTER = 22

export const CATCH_START = 7.4
export const CATCH_TIGHT = 2.15
export const CATCH_RUSH_RATE = 7.2
export const CATCH_EXIT_GAP = 8.6
/** Safe running after the first hit before the auntie peels off and forgiveness resets. */
export const CHASE_ESCAPE_SECONDS = 8.4
export const CHASE_ESCAPE_METERS = 78
export const CATCH_CINEMATIC = 1.42

export const STORAGE_BEST = 'wuhan-metro-runner-best'
export const STORAGE_MUTE = 'wuhan-metro-runner-mute'

export const HUMOR_LINES = [
  '早高峰冲刺！',
  '黄鹤楼还在后头！',
  '过早能量满格！',
  '户部巷好香！',
  '莫慌，还赶得上！',
  '热干面还没拌匀！',
] as const

export const COMBO_FLOATS = [
  { at: 4, text: '虚浮！', color: '#7ad7ff' },
  { at: 8, text: '蛮扎实！', color: '#ffe08a' },
  { at: 14, text: '过早满格！', color: '#ff9a4a' },
  { at: 20, text: '勒个才叫跑酷！', color: '#ff8fb8' },
] as const

export const TRAIN_LENGTH = 16.2
export const TRAIN_RAMP = 2.8
export const TRAIN_REAR_RAMP = 1.35
