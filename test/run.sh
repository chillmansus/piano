#!/bin/sh
# Chạy song song theo từng loại đàn
cd "$(dirname "$0")"
for p in 0 1 3; do node accuracy.mjs $p > "out$p.tmp" 2>&1 & done
wait; cat out*.tmp; rm -f out0.tmp out1.tmp out3.tmp
