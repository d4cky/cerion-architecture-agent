/** Next unused "Generator N" label — avoids "copy copy copy" chains on duplicate. */
export function nextGeneratorName(existingNames: string[]): string {
  const used = new Set(existingNames);
  let n = 1;
  while (used.has(`Generator ${n}`)) n += 1;
  return `Generator ${n}`;
}
