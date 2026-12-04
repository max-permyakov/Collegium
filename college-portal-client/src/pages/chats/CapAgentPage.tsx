import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';

type Turn = { requestId: string; question: string; answer: string };
type Question = { requestId: string; text: string };

export default function CapAgentPage() {
  const { user } = useAuth();
  return user ? <Conversation key={user.id} userId={user.id} /> : null;
}

function Conversation({ userId }: { userId: string }) {
  const client = useQueryClient();
  const queryKey = ['cap-agent', userId];
  const [draft, setDraft] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const history = useQuery({
    queryKey,
    queryFn: async ({ signal }) => (await api.get<Turn[]>('/chats/agent', { signal })).data,
  });
  const send = useMutation({
    mutationFn: async (question: Question) =>
      (await api.post<Turn>('/chats/agent', question, { timeout: 118000 })).data,
    onSuccess: (turn) => {
      client.setQueryData<Turn[]>(queryKey, (old = []) =>
        [...old.filter(t => t.requestId !== turn.requestId), turn].slice(-50));
      setDraft('');
    },
  });
  const clearHistory = useMutation({
    mutationFn: () => api.delete('/chats/agent'),
    onSuccess: async () => {
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData<Turn[]>(queryKey, []);
      send.reset();
    },
  });
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [history.data, send.isPending]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || send.isPending || clearHistory.isPending) return;
    clearHistory.reset();
    const requestId = send.isError && send.variables?.text === text
      ? send.variables.requestId : crypto.randomUUID();
    send.mutate({ text, requestId });
  }

  return (
    <section className="flex flex-col flex-1 min-h-0">
      <header className="flex items-center gap-3 p-4 border-b border-dark-border">
        <Link to="/chats" aria-label="Назад к чатам" className="text-xl lg:hidden">←</Link>
        <span aria-hidden="true" className="text-2xl">🧢</span>
        <h1 className="font-semibold">Агент в кепке</h1>
        {Boolean(history.data?.length) && <Button type="button" className="ml-auto" variant="ghost" size="sm"
          disabled={send.isPending || clearHistory.isPending}
          onClick={() => {
            if (window.confirm('Удалить всю переписку с Агентом в кепке? Восстановить её не получится.'))
              clearHistory.mutate();
          }}>
          {clearHistory.isPending ? 'Очищаем…' : 'Очистить историю'}
        </Button>}
      </header>
      {clearHistory.isError && <p role="alert" className="px-4 pt-2 text-sm text-red-400">
        {isAxiosError(clearHistory.error) && clearHistory.error.response?.status === 429
          ? 'Агент сейчас отвечает. Попробуй очистить историю чуть позже.'
          : 'Не удалось очистить историю. Попробуй ещё раз.'}
      </p>}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
        {history.isLoading && <p role="status">Загрузка переписки…</p>}
        {history.isError && <button onClick={() => history.refetch()}>Загрузить переписку ещё раз</button>}
        {history.data?.length === 0 && <p className="text-dark-textMuted">Что хочешь спросить?</p>}
        {history.data?.map(turn => (
          <div key={turn.requestId} className="space-y-2">
            <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-primary-500/20 px-4 py-2">{turn.question}</p>
            <p className="w-fit max-w-[90%] whitespace-pre-wrap break-words rounded-2xl bg-dark-border/60 px-4 py-2">{turn.answer}</p>
          </div>
        ))}
        {send.isPending && <div className="space-y-2">
          <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-primary-500/20 px-4 py-2">{send.variables.text}</p>
          <p role="status" className="text-sm text-dark-textMuted">Агент печатает…</p>
        </div>}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-dark-border">
        {send.isError && <p role="alert" className="mb-2 text-sm text-red-400">
          {isAxiosError(send.error) && send.error.response?.status === 429
            ? 'Агент занят. Попробуй чуть позже.' : 'Не удалось получить ответ. Можно повторить отправку.'}
        </p>}
        <div className="flex gap-2">
          <input aria-label="Сообщение агенту" placeholder="Сообщение агенту…" maxLength={600}
            className="min-w-0 flex-1 rounded-xl bg-dark-border/50 px-3" value={draft}
            disabled={send.isPending} onChange={e => setDraft(e.target.value)} />
          <Button type="submit" disabled={!draft.trim() || send.isPending || clearHistory.isPending || !history.data}>Отправить</Button>
        </div>
      </form>
    </section>
  );
}
