import ElementScreen from '../features/element/ElementScreen.vue';
import ReviewScreen from '../features/review/ReviewScreen.vue';
import type { RouteRecordRaw } from 'vue-router';
import HomeScreen from '../features/home/HomeScreen.vue';
import InventoryScreen from '../features/inventory/InventoryScreen.vue';
import ReportsScreen from '../features/reports/ReportsScreen.vue';
import DiagramsScreen from '../features/diagrams/DiagramsScreen.vue';
import AdminScreen from '../features/admin/AdminScreen.vue';
import SettingsScreen from '../features/settings/SettingsScreen.vue';
import NotFoundScreen from '../features/common/NotFoundScreen.vue';
import HostScreen from './HostScreen';

declare module 'vue-router' {
  interface RouteMeta {
    /** Open only when the features allow Administration and the source says the user may (Req 4.1). */
    requiresAdmin?: boolean;
    /** Open only when the source keeps settings for the signed-in account (Req 4.7). */
    requiresAccount?: boolean;
  }
}

export const ROUTES: RouteRecordRaw[] = [
  { path: '/element', name: 'element', component: ElementScreen },
  { path: '/review', name: 'review', component: ReviewScreen },
  { path: '/', name: 'home', component: HomeScreen },
  { path: '/inventory', name: 'inventory', component: InventoryScreen },
  { path: '/reports', name: 'reports', component: ReportsScreen },
  { path: '/diagrams', name: 'diagrams', component: DiagramsScreen },
  { path: '/admin', name: 'admin', component: AdminScreen, meta: { requiresAdmin: true } },
  { path: '/settings', name: 'settings', component: SettingsScreen, meta: { requiresAccount: true } },
  // The host's own screens (Req 4.5, WD-85); an id the host did not give shows Nothing here.
  { path: '/x/:id', name: 'host-screen', component: HostScreen },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundScreen },
];
