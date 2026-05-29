'use client';

import { useEffect, useRef } from 'react';
import type { MatchedOperator } from '@/lib/api';

interface MapProps {
  matchings?: MatchedOperator[];
  scenario?: {
    latitude: number;
    longitude: number;
    region: string;
    type: string;
    severity?: string;
    golden_time_minutes: number;
  };
  operatorPositions?: Array<{ lat: number; lon: number }>;
}

declare global {
  interface Window {
    Cesium: any;
    CESIUM_BASE_URL: string;
  }
}

const CESIUM_VERSION = '1.115';
const CESIUM_CDN_BASE = `https://cesium.com/downloads/cesiumjs/releases/${CESIUM_VERSION}/Build/Cesium/`;

let cesiumLoadPromise: Promise<void> | null = null;

function loadCesium(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.Cesium) return Promise.resolve();
  if (cesiumLoadPromise) return cesiumLoadPromise;

  cesiumLoadPromise = new Promise((resolve, reject) => {
    window.CESIUM_BASE_URL = CESIUM_CDN_BASE;

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = `${CESIUM_CDN_BASE}Widgets/widgets.css`;
    document.head.appendChild(link);

    const s = document.createElement('script');
    s.src = `${CESIUM_CDN_BASE}Cesium.js`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Cesium CDN load failed'));
    document.head.appendChild(s);
  });
  return cesiumLoadPromise;
}

export default function VWorldMap3D({ matchings, scenario, operatorPositions }: MapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const dynamicEntitiesRef = useRef<any[]>([]);
  const operatorEntitiesRef = useRef<any[]>([]);
  const readyRef = useRef(false);

  // === MOUNT: Cesium 로드 + Viewer 생성 ===
  useEffect(() => {
    if (!containerRef.current) return;
    const vworldKey = process.env.NEXT_PUBLIC_VWORLD_KEY;
    if (!vworldKey) {
      console.error('[VWorldMap3D] NEXT_PUBLIC_VWORLD_KEY env not set');
      return;
    }

    let cancelled = false;

    loadCesium()
      .then(async () => {
        if (cancelled || !containerRef.current) return;
        const Cesium = window.Cesium;

        // Cesium Ion 토큰이 있으면 3D 지형·건물 활성화 (선택)
        const ionToken = process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN;
        if (ionToken) {
          Cesium.Ion.defaultAccessToken = ionToken;
        }

        // VWorld WMTS 타일 — 'midnight' 레이어 (다크 콕핏 톤)
        const vworldImagery = new Cesium.UrlTemplateImageryProvider({
          url: `https://api.vworld.kr/req/wmts/1.0.0/${vworldKey}/midnight/{z}/{y}/{x}.png`,
          minimumLevel: 0,
          maximumLevel: 18,
          credit: 'VWorld',
        });

        // 3D 지형 — Ion 토큰 있을 때만 산·계곡 입체화
        let terrainProvider: any = new Cesium.EllipsoidTerrainProvider();
        if (ionToken) {
          try {
            terrainProvider = await Cesium.createWorldTerrainAsync({
              requestVertexNormals: true,
            });
          } catch (e) {
            console.warn('[VWorldMap3D] terrain load failed, using flat ellipsoid', e);
          }
        }

        const viewer = new Cesium.Viewer(containerRef.current, {
          imageryProvider: vworldImagery,
          terrainProvider,
          baseLayerPicker: false,
          geocoder: false,
          homeButton: false,
          sceneModePicker: false,
          navigationHelpButton: false,
          animation: false,
          timeline: false,
          fullscreenButton: false,
          infoBox: false,
          selectionIndicator: false,
          shadows: false,
          shouldAnimate: false,
          skyBox: false,
        });

        // 3D 건물 — Ion 토큰 있을 때만 OSM Buildings 로드
        if (ionToken) {
          try {
            const buildings = await Cesium.createOsmBuildingsAsync();
            viewer.scene.primitives.add(buildings);
          } catch (e) {
            console.warn('[VWorldMap3D] OSM Buildings load failed (non-fatal)', e);
          }
        }

        // 콕핏 다크 분위기
        viewer.scene.backgroundColor = Cesium.Color.fromCssColorString('#040608');
        viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString('#0a1428');
        viewer.scene.skyAtmosphere.show = true;
        try {
          viewer.scene.skyAtmosphere.hueShift = 0.0;
          viewer.scene.skyAtmosphere.saturationShift = -0.3;
          viewer.scene.skyAtmosphere.brightnessShift = -0.3;
        } catch {/* noop */}
        viewer.scene.globe.enableLighting = false;
        viewer.scene.fog.enabled = true;
        viewer.scene.globe.showGroundAtmosphere = true;

        // Cesium 로고/credit 숨기기
        try {
          (viewer.cesiumWidget.creditContainer as HTMLElement).style.display = 'none';
        } catch {/* noop */}

        // 초기 카메라 — 한반도 전체
        viewer.camera.setView({
          destination: Cesium.Cartesian3.fromDegrees(127.8, 35.5, 1800000),
          orientation: {
            heading: 0,
            pitch: Cesium.Math.toRadians(-70),
            roll: 0,
          },
        });

        viewerRef.current = viewer;
        readyRef.current = true;

        // 사업자 배경 점 (옵션)
        if (operatorPositions && operatorPositions.length > 0) {
          operatorPositions.forEach((op) => {
            const e = viewer.entities.add({
              position: Cesium.Cartesian3.fromDegrees(op.lon, op.lat, 0),
              point: {
                pixelSize: 3,
                color: Cesium.Color.fromCssColorString('#ffd84a').withAlpha(0.55),
                heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
              },
            });
            operatorEntitiesRef.current.push(e);
          });
        }

        rebuildDynamic();
      })
      .catch((err) => {
        console.error('[VWorldMap3D]', err);
      });

    return () => {
      cancelled = true;
      try {
        viewerRef.current?.destroy?.();
      } catch {/* noop */}
      viewerRef.current = null;
      operatorEntitiesRef.current = [];
      dynamicEntitiesRef.current = [];
      readyRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // === UPDATE: scenario/matchings 변경 시 동적 엔티티 재구성 ===
  useEffect(() => {
    if (!readyRef.current) {
      const t = setInterval(() => {
        if (readyRef.current) {
          clearInterval(t);
          rebuildDynamic();
        }
      }, 80);
      return () => clearInterval(t);
    }
    rebuildDynamic();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scenario, matchings]);

  function rebuildDynamic() {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    if (!viewer || !Cesium) return;

    dynamicEntitiesRef.current.forEach((e) => viewer.entities.remove(e));
    dynamicEntitiesRef.current = [];

    if (!scenario) return;

    const scLon = Number(scenario.longitude);
    const scLat = Number(scenario.latitude);
    const critical = scenario.severity === 'critical' || scenario.severity === 'high';
    const beaconColor = Cesium.Color.fromCssColorString(critical ? '#ff3b4a' : '#ff7a3b');

    // 재난 비콘 — 3D 기둥 + 점 + 라벨
    const beacon = viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(scLon, scLat, 0),
      point: {
        pixelSize: 16,
        color: beaconColor,
        outlineColor: Cesium.Color.WHITE.withAlpha(0.9),
        outlineWidth: 2,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      cylinder: {
        length: 6000,
        topRadius: 0,
        bottomRadius: 1800,
        material: beaconColor.withAlpha(0.35),
        outline: true,
        outlineColor: beaconColor.withAlpha(0.85),
      },
      label: {
        text: scenario.region || '',
        font: '13px monospace',
        fillColor: Cesium.Color.fromCssColorString('#ff8a96'),
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, -30),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    dynamicEntitiesRef.current.push(beacon);

    // 골든타임 원 — 분 × 1.5km (드론 60km/h 가정)
    const gtKm = (scenario.golden_time_minutes || 30) * 1.5;
    const gtRing = viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(scLon, scLat, 0),
      ellipse: {
        semiMajorAxis: gtKm * 1000,
        semiMinorAxis: gtKm * 1000,
        material: beaconColor.withAlpha(0.08),
        outline: true,
        outlineColor: beaconColor.withAlpha(0.7),
        outlineWidth: 2,
        height: 0,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
      },
    });
    dynamicEntitiesRef.current.push(gtRing);

    // 매칭 라인 + 사업자 점
    if (matchings && matchings.length > 0) {
      const angleStep = (Math.PI * 2) / matchings.length;
      matchings.forEach((m, i) => {
        const arrival = m.predicted_arrival_minutes || 15;
        const radiusDeg = 0.25 + arrival * 0.025;
        const angle = i * angleStep;
        const opLat = (m as any).operator_lat ?? scLat + Math.cos(angle) * radiusDeg;
        const opLon =
          (m as any).operator_lon ??
          scLon + (Math.sin(angle) * radiusDeg) / Math.cos((scLat * Math.PI) / 180);

        const matchColor = Cesium.Color.fromCssColorString(
          m.meets_golden_time ? '#10ffa1' : '#ffd84a'
        );

        // 사업자 점 + 라벨
        const opDot = viewer.entities.add({
          position: Cesium.Cartesian3.fromDegrees(opLon, opLat, 0),
          point: {
            pixelSize: 12,
            color: matchColor,
            outlineColor: Cesium.Color.BLACK.withAlpha(0.6),
            outlineWidth: 1,
            heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          label: {
            text: `#${i + 1} ${m.operator_name}`,
            font: '11px monospace',
            fillColor: matchColor,
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 2,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new Cesium.Cartesian2(10, 0),
            horizontalOrigin: Cesium.HorizontalOrigin.LEFT,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        });
        dynamicEntitiesRef.current.push(opDot);

        // 매칭 호 (포물선)
        const arcPositions = buildArcPositions(opLon, opLat, scLon, scLat, 32, 20000);
        const arcLine = viewer.entities.add({
          polyline: {
            positions: arcPositions,
            width: 2.5,
            material: new Cesium.PolylineGlowMaterialProperty({
              glowPower: 0.25,
              color: matchColor.withAlpha(0.9),
            }),
            arcType: Cesium.ArcType.NONE,
          },
        });
        dynamicEntitiesRef.current.push(arcLine);
      });
    }

    // 카메라 이동: 재난지 줌인
    try {
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(scLon, scLat - 0.5, 250000),
        orientation: {
          heading: 0,
          pitch: Cesium.Math.toRadians(-55),
          roll: 0,
        },
        duration: 1.4,
      });
    } catch {/* noop */}
  }

  function buildArcPositions(
    lon1: number,
    lat1: number,
    lon2: number,
    lat2: number,
    segments: number,
    peakHeight: number
  ): any[] {
    const Cesium = window.Cesium;
    const positions: any[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const lon = lon1 + (lon2 - lon1) * t;
      const lat = lat1 + (lat2 - lat1) * t;
      const height = Math.sin(Math.PI * t) * peakHeight;
      positions.push(Cesium.Cartesian3.fromDegrees(lon, lat, height));
    }
    return positions;
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-full"
      style={{ background: '#040608' }}
    />
  );
}
