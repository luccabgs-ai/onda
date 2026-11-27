'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * Dispara `carregar` no mount e, se ela falhar (rede instável, blip transitório do Supabase
 * etc.), tenta de novo automaticamente com backoff (3s, 6s, 12s... até 30s) em vez de deixar
 * o estado vazio parado pra sempre. Foi assim que os cards de um projeto sumiram da tela numa
 * vez em que os dados nunca saíram do banco — só a primeira tentativa de conexão falhou.
 *
 * Também recarrega quando o app volta a ficar visível depois de um tempo: sem isso, uma aba do
 * PC aberta desde ontem (ou o app do celular parado na memória) mostrava dado velho, e o que foi
 * marcado no outro aparelho parecia não ter chegado.
 */
const RECARREGAR_APOS_MS = 30_000;

export function useRetryFetch(carregar: () => Promise<void>) {
  const [erro, setErro] = useState(false);
  const [tentativa, setTentativa] = useState(0);
  const [rodada, setRodada] = useState(0);
  const ultimaCarga = useRef(0);
  const carregarRef = useRef(carregar);

  useEffect(() => {
    carregarRef.current = carregar;
  });

  useEffect(() => {
    let cancelado = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    ultimaCarga.current = Date.now();
    carregarRef.current()
      .then(() => { if (!cancelado) setErro(false); })
      .catch(() => {
        if (cancelado) return;
        setErro(true);
        const espera = Math.min(3000 * 2 ** tentativa, 30000);
        timeoutId = setTimeout(() => { if (!cancelado) setTentativa(t => t + 1); }, espera);
      });

    return () => {
      cancelado = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [tentativa, rodada]);

  useEffect(() => {
    const aoVoltar = () => {
      if (document.visibilityState === 'visible' && Date.now() - ultimaCarga.current > RECARREGAR_APOS_MS) {
        setRodada(r => r + 1);
      }
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => document.removeEventListener('visibilitychange', aoVoltar);
  }, []);

  return erro;
}
