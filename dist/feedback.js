// Agentation visual-feedback toolbar for the standalone page. Loaded only with
// ?feedback=1; its React and agentation modules come from esm.sh via the
// page's import map. Not part of the embeddable library.
const [{ default: React }, { createRoot }, { Agentation }] = await Promise.all([
  import('react'),
  import('react-dom/client'),
  import('agentation'),
]);
const root = document.createElement('div');
root.id = 'agentation-root';
document.body.appendChild(root);
createRoot(root).render(React.createElement(Agentation));
