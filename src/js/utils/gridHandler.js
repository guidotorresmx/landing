const wrapper = document.getElementById("tiles");

function createTile(gridProps, index, columns) {
  const tile = document.createElement("div");
  tile.style.opacity = gridProps.toggled ? 0.14 : 0.94;
  tile.classList.add("tile");
  tile.classList.add(`column-${index % columns}`);
  tile.classList.add(`row-${Math.floor(index / columns)}`);
  tile.dataset.index = String(index);
  return tile;
}

function createTiles(gridProps, quantity, columns) {
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < quantity; index++) {
    fragment.appendChild(createTile(gridProps, index, columns));
  }
  wrapper.appendChild(fragment);
}

export function getGridSize(gridProps) {
  const width = wrapper ? wrapper.clientWidth : window.innerWidth;
  const height = wrapper ? wrapper.clientHeight : window.innerHeight;
  const columns = Math.max(4, Math.floor(width / gridProps.pxSize));
  const rows = Math.max(4, Math.floor(height / gridProps.pxSize));
  return [columns, rows];
}

export function createGrid(gridProps) {
  if (!wrapper) return;
  wrapper.innerHTML = "";
  const [columns, rows] = getGridSize(gridProps);
  wrapper.style.setProperty("--columns", columns);
  wrapper.style.setProperty("--rows", rows);
  createTiles(gridProps, columns * rows, columns);
}

export function updateGrid(gridProps, handleOnClick) {
  createGrid(gridProps);
  if (!wrapper) return;
  wrapper.querySelectorAll(".tile").forEach((tile) => {
    tile.addEventListener("pointerdown", () =>
      handleOnClick(Number(tile.dataset.index))
    );
  });
}

export default { getGridSize, createGrid };
