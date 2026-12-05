import { View } from 'react-native';
import { Empty, Loader, Screen, TopBar, useAsync } from '../components/ui';
import { RestaurantCard } from '../components/store';
import { meApi } from '../lib/api';

export default function Favorites() {
  const { data, loading } = useAsync(() => meApi.favorites(), []);
  return <Screen padded={false}>
    <TopBar title="المحلات المفضلة" />
    <View style={{ padding: 16 }}>
      {loading && !data ? <Loader full={false} /> : !data?.length ? <Empty icon="heart" title="مفيش محلات مفضلة">دوس على القلب في صفحة أي محل وهيظهر هنا.</Empty>
        : data.map((r) => <RestaurantCard key={r.id} r={r} />)}
    </View>
  </Screen>;
}
