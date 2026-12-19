"use client";

import type { ReactNode } from "react";

/** Passo a passo da overlay. Os nomes em negrito são os que aparecem no OBS em português. */
export default function ObsGuide({ busy, onCopy, onTest }: { busy: boolean; onCopy: () => void; onTest: () => void }) {
  const steps: [string, ReactNode][] = [
    [
      "Copie o link da overlay",
      <>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={onCopy}>Copiar link</button>
        <p className="muted">O link é só seu. Não mostre na live: com ele dá para mandar comandos no nome de outras pessoas.</p>
      </>,
    ],
    [
      "Crie a fonte no OBS",
      <>
        <p>Abra o OBS e clique na cena que você usa na live. No quadro <b>Fontes</b>, clique no <b>+</b> e escolha <b>Navegador</b>.</p>
        <p>Dê um nome fácil de achar, como “Pokémon da live”, e confirme.</p>
      </>,
    ],
    [
      "Preencha a janela que abrir",
      <>
        <p>Apague o que estiver em <b>URL</b> e cole o link. Confira o resto com a imagem abaixo e clique em <b>OK</b>.</p>
        <div className="obs-win" role="img" aria-label="Janela de propriedades da fonte no OBS: URL com o link copiado, largura 1920, altura 1080, e as opções Controlar áudio via OBS, Desativar fonte quando invisível e Atualizar o navegador quando a cena se tornar ativa desmarcadas.">
          <div className="obs-bar">Propriedades de “Pokémon da live”</div>
          <div className="obs-row"><span>Arquivo local</span><i className="obs-check" /></div>
          <div className="obs-row"><span>URL</span><em>cole o link aqui</em></div>
          <div className="obs-row"><span>Largura</span><em>1920</em></div>
          <div className="obs-row"><span>Altura</span><em>1080</em></div>
          <div className="obs-opt"><i className="obs-check" /> Controlar áudio via OBS</div>
          <div className="obs-opt"><i className="obs-check" /> Desativar fonte quando invisível</div>
          <div className="obs-opt"><i className="obs-check" /> Atualizar o navegador quando a cena se tornar ativa</div>
        </div>
        <p className="muted">Deixe as três opções de baixo <b>desmarcadas</b>. Se a overlay for desligada, os pontos e os pokémon param junto.</p>
      </>,
    ],
    [
      "Deixe por cima de tudo",
      <>
        <p>Na lista <b>Fontes</b>, arraste “Pokémon da live” para o topo, acima do jogo, da câmera e do chat.</p>
        <p>Clique nela com o botão direito e vá em <b>Transformar</b>, <b>Ajustar à tela</b>. Depois clique no cadeado ao lado do nome, para não arrastar sem querer.</p>
        <p className="muted">É normal não aparecer nada: ela fica transparente até surgir um pokémon.</p>
      </>,
    ],
    [
      "Faça o teste",
      <>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={onTest}>Testar no OBS</button>
        <p>Em alguns segundos desce um Rayquaza de mentira. Se você estiver ao vivo, a galera também vê, mas ninguém consegue capturar.</p>
      </>,
    ],
  ];

  return (
    <>
      <ol className="obs-steps">
        {steps.map(([title, body]) => (
          <li key={title}>
            <h3>{title}</h3>
            {body}
          </li>
        ))}
      </ol>
      <details className="obs-help">
        <summary>Não apareceu no teste</summary>
        <ul>
          <li>Veja se a cena aberta no OBS é a que tem a fonte, e se o olhinho ao lado do nome está ligado.</li>
          <li>Confira se a fonte está no topo da lista.</li>
          <li>Abra as propriedades da fonte e clique em <b>Atualizar o cache da página atual</b>.</li>
          <li>Se você trocou o link, o antigo parou de funcionar. Copie de novo e cole em <b>URL</b>.</li>
        </ul>
      </details>
      <details className="obs-help">
        <summary>Uso mais de uma cena</summary>
        <p>Não crie outra fonte. Clique com o botão direito na que já existe, escolha <b>Copiar</b>, abra a outra cena e use <b>Colar (referência)</b>.</p>
      </details>
    </>
  );
}
