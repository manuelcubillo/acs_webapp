"use client";

import { useSyncExternalStore } from "react";
import { ANCHORS } from "@/config/site";
import type { LeadKind } from "@/lib/leads/schema";

const KIND_BY_HASH: Record<string, LeadKind> = {
  [`#${ANCHORS.demo}`]: "demo",
  [`#${ANCHORS.contact}`]: "contact",
};

/** Last form asked for. Other anchors on the page leave it as it was. */
let selected: LeadKind = "demo";

function readHash(): LeadKind {
  selected = KIND_BY_HASH[window.location.hash] ?? selected;
  return selected;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** Form chosen through the address, so every button on the page is a plain link. */
export function useSelectedForm(): LeadKind {
  return useSyncExternalStore(subscribe, readHash, () => "demo");
}
