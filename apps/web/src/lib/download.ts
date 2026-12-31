/** Entrega um arquivo ao navegador como download. */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // O Safari ainda lê o endereço depois do clique.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
