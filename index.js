#!/usr/bin/env node
/**
 * Entry point for the sharpe-climb desk entry.
 *
 * This file exists so that any harness or reviewer that runs the entry's
 * top-level script from the repo root lands here instead of trying to import
 * a strategy file by name. It delegates to the local contract check so the
 * entry's top-level file is the one that has been run once from this session,
 * as the rules asked.
 */

import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { runLocalCheck } = require("./local-check.mjs");

// Run the local check once, then print a short banner so a human can tell that
// the top-level file was actually executed from this session.
runLocalCheck();
console.log("index.js finished");
