import anime from "animejs/lib/anime.es.js";
import { getGridSize, updateGrid } from "./utils/gridHandler";

const gridProps = {
  msSpeed: 42,
  pxSize: 56,
  toggled: false,
};

const updateStatusText = () => {
  const statusEl = document.getElementById("grid-status");
  if (!statusEl) return;
  statusEl.textContent = gridProps.toggled
    ? "Gradient revealed — click any tile to restore the dark grid"
    : "Click any tile to reveal or hide the gradient backdrop";
};

const handleOnClick = (index) => {
  gridProps.toggled = !gridProps.toggled;
  const [columns, rows] = getGridSize(gridProps);
  anime({
    targets: ".tile",
    opacity: gridProps.toggled ? 0.14 : 0.94,
    scale: [
      { value: 0.18, easing: "easeOutSine", duration: 60 },
      { value: 1, easing: "easeInOutQuad", duration: 110 },
    ],
    delay: anime.stagger(gridProps.msSpeed, {
      grid: [columns, rows],
      from: Number(index),
    }),
  });
  updateStatusText();
};

const handleOnLoad = () => {
  const [columns, rows] = getGridSize(gridProps);
  anime({
    targets: ".tile",
    scale: [
      { value: 0.15, easing: "easeOutSine", duration: 55 },
      { value: 1, easing: "easeInOutQuad", duration: 90 },
    ],
    delay: anime.stagger(gridProps.msSpeed, {
      grid: [columns, rows],
      from: "center",
    }),
  });
};

updateGrid(gridProps, handleOnClick);
updateStatusText();

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => updateGrid(gridProps, handleOnClick), 120);
});

window.addEventListener("load", handleOnLoad);

const waveBtn = document.getElementById("trigger-wave");
if (waveBtn) {
  waveBtn.addEventListener("click", () => {
    const [columns, rows] = getGridSize(gridProps);
    const centerIndex = Math.floor((columns * rows) / 2);
    handleOnClick(centerIndex);
  });
}
