import { logic } from "./logic";
import type { Builtin } from "./types";

export const BUILTINS: Readonly<Record<string, Builtin>> = { ...logic };
