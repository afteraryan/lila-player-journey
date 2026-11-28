"use client";

import { useEffect } from "react";

// Starts the viewer once the page shell is in the browser.
// A module runs only once, so a second mount (React dev mode) does not start it twice.
export default function ViewerBoot() {
  useEffect(() => {
    import("./viewer.js");
  }, []);
  return null;
}
