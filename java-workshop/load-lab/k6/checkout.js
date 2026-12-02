import http from 'k6/http';
import exec from 'k6/execution';
import { Counter, Trend } from 'k6/metrics';

const failures = new Counter('failed_responses');
const counts = {
  catalog: new Counter('catalog_calls'),
  reserve: new Counter('reserve_calls'),
  payment: new Counter('payment_calls'),
};

const latency = {
  catalog: new Trend('catalog_ms', true),
  reserve: new Trend('reserve_ms', true),
  payment: new Trend('payment_ms', true),
};

export const options = {
  discardResponseBodies: true,
  summaryTrendStats: ['med', 'p(95)', 'p(99)'],
  scenarios: {
    checkout: {
      executor: 'constant-arrival-rate',
      rate: 20, timeUnit: '1s', duration: '3s',
      preAllocatedVUs: 4, maxVUs: 8, gracefulStop: '2s',
    },
  },
};

export default function () {
  const i = exec.scenario.iterationInTest;
  const slot = i % 10;
  const operation = slot < 7 ? 'catalog' : slot < 9 ? 'reserve' : 'payment';
  const concert = (Math.floor(i / 10) + slot) % 6;
  const url = 'http://127.0.0.1:8080/bench/' + operation + '?event=' + concert;
  const options = {timeout: '1s', tags: {name: operation}, headers: {'X-Trial': __ENV.TRIAL_ID || ''}};
  const response = operation === 'catalog' ? http.get(url, options) : http.post(url, null, options);
  counts[operation].add(1);
  latency[operation].add(response.timings.duration);
  failures.add(response.status === 200 ? 0 : 1);
}

export function handleSummary(data) {
  const count = name => data.metrics[name]?.values.count || 0;
  const duration = data.metrics.http_req_duration?.values;
  const report = {
    total: count('http_reqs'), errors: count('failed_responses'), dropped: count('dropped_iterations'),
    catalog: count('catalog_calls'), reserve: count('reserve_calls'), payment: count('payment_calls'),
    p50Ms: duration?.med, p95Ms: duration?.['p(95)'], p99Ms: duration?.['p(99)'],
    elapsedMs: data.state.testRunDurationMs,
    catalogP95: data.metrics.catalog_ms?.values['p(95)'],
    reserveP95: data.metrics.reserve_ms?.values['p(95)'],
    paymentP95: data.metrics.payment_ms?.values['p(95)'],
  };
  return __ENV.REPORT_FILE
    ? { [__ENV.REPORT_FILE]: JSON.stringify(report) }
    : { stdout: JSON.stringify(report, null, 2) + '\n' };
}
