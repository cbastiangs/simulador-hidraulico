import { mount } from "svelte";
import NozzleContactSheet from "./NozzleContactSheet.svelte";
import "../styles/app.css";

const target = document.getElementById("nozzle-contact-sheet");

if (target) {
  const only = new URLSearchParams(window.location.search).get("only");
  mount(NozzleContactSheet, { target, props: { only } });
}
