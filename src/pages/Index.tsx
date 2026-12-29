import { useSeoMeta } from '@/hooks/useSeoMeta';
import { Feed } from '@/components/Feed';
import { useAppContext } from '@/hooks/useAppContext';
import { useFrontProtocol } from '@/ankh/hooks/useAnkh';
import { useLayoutOptions } from '@/contexts/LayoutContext';

const Index = () => {
  const { config } = useAppContext();
  const front = useFrontProtocol();

  useSeoMeta({
    title: config.appName,
    description: 'Your content. Your vibe. Your rules.',
  });

  useLayoutOptions({ showFAB: true, fabKind: 1, hasSubHeader: !!front });

  return <Feed />;
};

export default Index;
