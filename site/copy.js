// "Copy" buttons on the code blocks: copy the block's text and say so for a moment.
for (const button of document.querySelectorAll('.copy')) {
  button.hidden = !navigator.clipboard;
  button.addEventListener('click', async () => {
    const text = button.parentElement.querySelector('pre').innerText.trim();
    try {
      await navigator.clipboard.writeText(text);
      const label = button.textContent;
      button.textContent = button.dataset.copied;
      setTimeout(() => { button.textContent = label; }, 1500);
    } catch {
      button.hidden = true;
    }
  });
}
