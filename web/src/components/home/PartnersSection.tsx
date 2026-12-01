import ConfigImage from '../ConfigImage';
import { useSite } from '../../contexts/SiteContext';
import { configImageUrl } from '../../lib/configImage';
import { shuffleWithSeed } from '../../../../shared/posterPartners.ts';

/** Bande partenaires — `partners`, masquable par `settings.show_partners`. */
export default function PartnersSection() {
  const { config, partnerSeed } = useSite();
  // Ordre tiré au hasard à chaque visite, par la graine de la requête (`render.tsx`) : le
  // serveur et l'hydratation calculent le même ordre, rien ne « saute » au chargement.
  const ordered = partnerSeed === undefined ? config.partners : shuffleWithSeed(config.partners, partnerSeed);
  // Une entrée sans logo n'a rien à montrer : la liste affichée est celle des logos résolus.
  const partners = ordered
    .map((partner) => ({ ...partner, url: partner.url, logo: configImageUrl(partner.logo) }))
    .filter((partner) => partner.logo);

  if (!config.settings.show_partners || partners.length === 0) return null;

  return (
    <section className="bg-bg2">
      <div className="shell section [--sec-top:84px] pb-[84px]">
        <p className="text-center text-[13px] font-bold tracking-[0.14em] text-muted uppercase">
          Ils soutiennent le club
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          {partners.map((partner, index) => {
            const logo = (
              <ConfigImage loading="lazy" decoding="async"
                src={partner.logo!}
                alt={partner.name || ''}
                className="max-h-12 max-w-full w-auto object-contain"
              />
            );
            return (
              <div
                key={index}
                className="flex h-20 w-40 items-center justify-center rounded-soft border border-line bg-card px-6"
              >
                {partner.url ? (
                  <a href={partner.url} target="_blank" rel="noreferrer noopener" className="flex h-full w-full items-center justify-center">
                    {logo}
                  </a>
                ) : (
                  logo
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
