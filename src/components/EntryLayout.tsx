import type { ReactNode } from 'react';
import Image from 'next/image';

export default function EntryLayout({ children, home = false }: { children: ReactNode; home?: boolean }) {
  return (
    <main className={`entry-page${home ? ' entry-home-page' : ''}`}>
      <section className="entry-story" aria-labelledby="entry-title">
        <div className="entry-story-content">
          <Image className="entry-logo" src="/branding/cafeflow-logo.png" alt="CaféFlow Software Lab" width={260} height={146} priority />
          <span className="entry-overline">NEOPOP ARCADE · A NEW WAY TO LEARN</span>
          <h1 id="entry-title">Aprendizagem que transforma ideias em <em>projetos.</em></h1>
          <p>Participe da sua turma, desenvolva atividades, compartilhe ideias no InstaLab e acompanhe sua evolução em um ambiente educacional protegido.</p>
          <div className="entry-story-footer">
            <div className="entry-stats" aria-label="Informações da formação">
              <div><strong>05</strong><span>módulos conectados</span></div>
              <div><strong>20h</strong><span>de aprendizagem</span></div>
              <div><strong>100%</strong><span>ambiente de treino</span></div>
            </div>
            <figure className="entry-qr">
              <a
                href="https://docs.google.com/forms/d/e/1FAIpQLSfgJR3K75tCeaICXqwyeSWbbKzBEVbuLOItzTZUSkTm4j7D4w/viewform"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Abrir o formulário de inscrição"
              >
                <Image src="/branding/cafeflow-registration-qr.png" alt="QR code para o formulário de inscrição do CaféFlow Lab" width={278} height={278} />
              </a>
            </figure>
          </div>
        </div>
      </section>
      <section className="entry-form-column" aria-label="Entrada do aluno">
        {children}
      </section>
    </main>
  );
}
