// The app's JSX compiles to the classic runtime under vitest, and some screens
// build JSX at module level. Import this before any of them.
import * as React from "react";

Object.assign(globalThis, { React });

export { React };
