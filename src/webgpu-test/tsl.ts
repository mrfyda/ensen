// PROTOTYPE — TSL without its types, which do not follow a graph that is put together at run time.

import * as TSL from "three/tsl";

export type N = any;
export const T: Record<string, N> = TSL;
