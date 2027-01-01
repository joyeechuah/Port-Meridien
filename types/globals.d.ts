// What the game's scripts get from outside, for the type check (npm run typecheck): three.js r128, which comes with it, and
// the Firebase compat SDK, loaded on demand from cdnjs. Both are typed loosely: the check is about the game's own code.
declare const THREE: any;
interface Window { [key: string]: any }
// browser features the game checks for before using them
interface Navigator { audioSession?: any; globalPrivacyControl?: boolean }
interface Performance { memory?: any }
// a home's layout (js/home.js). walls is there only once one has been built (Life 2 step 3)
interface HomeWall { kind: string; dir: string; x: number; z: number; len: number }
interface HomePlan { v: number; wall: string; floor: string; items: { id: string; x: number; z: number; r: number }[]; walls?: HomeWall[]; kit?: number }
// elements and event targets: the game reads and sets properties across element kinds (an input's value, a
// canvas's context) without casting each lookup
interface EventTarget { [key: string]: any }
interface Element { [key: string]: any }
interface ParentNode { [key: string]: any }
