import Image from "next/image";

/** Captura do próprio app, com dados de exemplo, na versão do tema em uso.
 *  A que fica escondida não é baixada. */
export function ProductShot({ name, alt, width, height, className = "" }: {
  name: string; alt: string; width: number; height: number; className?: string;
}) {
  const shared = { width, height, unoptimized: true } as const;
  const look = `w-full h-auto rounded-[14px] border border-[var(--border-strong)] shadow-[var(--shadow)] ${className}`;
  return (
    <>
      <Image {...shared} src={`/telas/${name}-claro.webp`} alt={alt} className={`${look} dark:hidden`} />
      <Image {...shared} src={`/telas/${name}-escuro.webp`} alt={alt} className={`${look} hidden dark:block`} />
    </>
  );
}
