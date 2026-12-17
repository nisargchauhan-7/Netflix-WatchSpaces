#!/bin/sh
# Makes a tiny 3-quality HLS stream (VP9 in fMP4, plays in Playwright's Chromium) for the player tests.
set -e
D="$(dirname "$0")/out/hls"; mkdir -p "$D"; cd "$D"
[ -f master.m3u8 ] && exit 0
i=1
for spec in "320x180 150k" "640x360 400k" "960x540 800k"; do
  set -- $spec
  ffmpeg -loglevel error -y -f lavfi -i "testsrc=size=$1:rate=15" -t 40 -c:v libvpx-vp9 -b:v $2 -g 30 -keyint_min 30 -an \
    -f hls -hls_time 4 -hls_segment_type fmp4 -hls_fmp4_init_filename "init$i.mp4" -hls_segment_filename "s${i}_%03d.m4s" -hls_playlist_type vod "v$i.m3u8"
  i=$((i+1))
done
cat > master.m3u8 <<'M'
#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=170000,RESOLUTION=320x180,CODECS="vp09.00.10.08"
v1.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=450000,RESOLUTION=640x360,CODECS="vp09.00.10.08"
v2.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=960x540,CODECS="vp09.00.10.08"
v3.m3u8
M
