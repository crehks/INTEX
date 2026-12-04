// Keep the Our Work cards as native disclosures. On desktop, a single open area
// becomes the main panel while the other two remain visible as compact previews.
// Without this script the details still open normally in document flow.
document.querySelectorAll('.areas').forEach((areas) => {
  const items = Array.from(areas.querySelectorAll('.area'));
  if (items.length < 2) return;

  let changingGroup = false;

  items.forEach((item, index) => {
    item.addEventListener('toggle', () => {
      if (changingGroup) return;

      if (item.open) {
        changingGroup = true;
        items.forEach((other) => {
          if (other !== item && other.open) other.open = false;
        });
        areas.dataset.active = String(index);
        changingGroup = false;
      } else if (!items.some((other) => other.open)) {
        delete areas.dataset.active;
      }
    });
  });

  areas.classList.add('areas--interactive');
  const requestedArea = new URLSearchParams(window.location.search).get('work');
  const requestedItem = items.find((item) => item.id === requestedArea);
  if (requestedItem) requestedItem.open = true;
  const openIndex = items.findIndex((item) => item.open);
  if (openIndex >= 0) areas.dataset.active = String(openIndex);
});
