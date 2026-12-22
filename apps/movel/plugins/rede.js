// O OkHttp que o React Native traz experimenta os endereços do servidor um a um, sem limite de tempo. Num Wi-Fi com IPv6
// anunciado mas avariado (acontece, e a Cloudflare dá sempre endereços IPv6) os pedidos da app ficavam pendurados,
// enquanto o browser passava ao IPv4. Aqui: IPv4 primeiro, e 6 segundos para cada endereço antes de passar ao seguinte.
const { withMainApplication } = require('expo/config-plugins');

module.exports = (config) => withMainApplication(config, (c) => {
  const s = c.modResults.contents; if (s.includes('setOkHttpClientFactory')) return c;
  const out = s.replace(/(override fun onCreate\(\) \{\s*super\.onCreate\(\)\n)/, `$1    com.facebook.react.modules.network.OkHttpClientProvider.setOkHttpClientFactory(com.facebook.react.modules.network.OkHttpClientFactory {
      com.facebook.react.modules.network.OkHttpClientProvider.createClientBuilder()
        .connectTimeout(6, java.util.concurrent.TimeUnit.SECONDS)
        .dns(object : okhttp3.Dns {
          override fun lookup(hostname: String) = okhttp3.Dns.SYSTEM.lookup(hostname).sortedBy { it is java.net.Inet6Address }
        })
        .build()
    })
`);
  if (out === s) throw new Error('rede.js: o MainApplication do Expo mudou, revê este plugin');
  c.modResults.contents = out; return c;
});
