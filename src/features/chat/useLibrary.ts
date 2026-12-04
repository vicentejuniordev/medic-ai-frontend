import { useEffect, useRef, useState } from 'react';
import { api, errorMessage, type Resource, type Topic } from './service';
export function useLibrary(search: string) {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [topicError, setTopicError] = useState('');
  const [revision, setRevision] = useState(0);
  const version = useRef(0);
  const paging = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    api.topics(controller.signal).then(page => { setTopics(page.items); setTopicError(''); }).catch(error => { if (!controller.signal.aborted) setTopicError(errorMessage(error)); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const current = ++version.current;
    const controller = new AbortController();
    setLoading(true); setError(''); setResources([]); setCursor(null);
    const timer = setTimeout(() => {
      api.resources(search, null, controller.signal).then(page => {
        if (current === version.current && !controller.signal.aborted) { setResources(page.items); setCursor(page.nextCursor); }
      }).catch(error => { if (!controller.signal.aborted) setError(errorMessage(error)); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [search, revision]);
  async function more() {
    if (!cursor || loading || paging.current) return;
    const current = version.current;
    paging.current = true; setLoading(true); setError('');
    try {
      const page = await api.resources(search, cursor);
      if (current === version.current) { setResources(items => [...new Map([...items, ...page.items].map(r => [r.id, r])).values()]); setCursor(page.nextCursor); }
    } catch (error) { if (current === version.current) setError(errorMessage(error)); }
    finally { paging.current = false; if (current === version.current) setLoading(false); }
  }
  return { topics, resources, cursor, loading, error, topicError, more, reload: () => setRevision(n => n + 1) };
}
