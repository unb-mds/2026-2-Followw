FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium-headless-shell chromium-sandbox curl fontconfig fonts-liberation socat \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home renderer \
    && printf '%s\n' '<fontconfig><alias><family>Verdana</family><accept><family>Liberation Sans</family></accept></alias></fontconfig>' > /etc/fonts/conf.d/30-followw.conf

USER renderer
# O CDP do Chromium escuta em loopback. O relay só atende a rede interna.
CMD ["sh", "-ec", "fc-match Verdana; fc-match Verdana:bold; reg=$(fc-match -f '%{family}|%{file}' Verdana); bold=$(fc-match -f '%{family}|%{file}|%{embolden}' Verdana:bold); reg_file=${reg#*|}; bold_rest=${bold#*|}; bold_file=${bold_rest%|*}; bold_emb=${bold_rest#*|}; [ \"${reg%%|*}\" = Verdana ] || echo 'WARNING: Verdana ausente, usando fallback'; [ \"${bold%%|*}\" = Verdana ] && [ \"$bold_file\" != \"$reg_file\" ] && [ \"$bold_emb\" != True ] || echo 'WARNING: Verdana:bold ausente ou sintetizado, usando fallback'; socat TCP-LISTEN:9222,reuseaddr,fork TCP:127.0.0.1:9223 & exec chromium-headless-shell --remote-debugging-port=9223 --disable-background-networking --no-first-run about:blank"]
