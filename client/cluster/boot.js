// t2124 stage 6: loaded as a module right before main.js; installs window.SH_CLUSTER only when the cluster mode is on (crew flag / html switch)
import { installShCluster } from './sh-cluster.js?v=t2142-t2283-smooth-autoopen-v1-t2320-qr-v1-t2350-finish-smooth-v1-t2370-s71-v1-t2360c-standby-v1-t2497-wait-v7-t2560-hunt108-v1-t2619-qexit-v1-t2631-guards-v1-t2655-gate-v1-t2704u-seat-v1-t2707u-noreturn-v1-t2714u-flow-v2-t2721u-s121-v3-t2800-v4-t2801v3-t2802v5-t2803v1-t2804v1-t2805v1-t3020v7-t3032v8-t3047v1-t3048v1-t3050v1';
try { installShCluster(); } catch (e) { console.warn('sh-cluster', e); }
