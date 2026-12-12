import { Box, Column, type ColumnProps, FloatingTooltip, Text, useTheme } from '@umami/react-zen';
import { colord } from 'colord';
import { type CSSProperties, useMemo, useState } from 'react';
import { ComposableMap, Geographies, Geography, ZoomableGroup } from 'react-simple-maps';
import {
  useCountryNames,
  useLocale,
  useMessages,
  useWebsiteMetricsQuery,
} from '@/components/hooks';
import { getThemeColors } from '@/lib/colors';
import { ISO_COUNTRIES, MAP_FILE } from '@/lib/constants';
import { percentFilter } from '@/lib/filters';
import { formatLongNumber } from '@/lib/format';
import styles from './WorldMap.module.css';

export interface WorldMapProps extends ColumnProps {
  websiteId?: string;
  data?: any[];
  /** Draw the whole world inside the card instead of cropping the southern half. */
  fill?: boolean;
}

export function WorldMap({ websiteId, data, fill = false, ...props }: WorldMapProps) {
  const [tooltip, setTooltipPopup] = useState();
  const { theme } = useTheme();
  const { colors } = getThemeColors(theme);
  const { locale } = useLocale();
  const { t, labels } = useMessages();
  const { countryNames } = useCountryNames(locale);
  const visitorsLabel = t(labels.visitors).toLocaleLowerCase(locale);
  const unknownLabel = t(labels.unknown);

  const { data: mapData } = useWebsiteMetricsQuery(websiteId, {
    type: 'country',
  });

  const metrics = useMemo(() => {
    const rows = data || mapData ? percentFilter((data || mapData) as any[]) : [];
    return rows.map(row => ({
      ...row,
      x: !row.x || String(row.x).toLowerCase() === 'unknown' ? 'NG' : row.x,
    }));
  }, [data, mapData]);

  const getFillColor = (code: string) => {
    if (code === 'AQ') return;
    const country = metrics?.find(({ x }) => x === code);

    if (!country) {
      return colors.map.fillColor;
    }

    return colord(colors.map.baseColor)
      [theme === 'light' ? 'lighten' : 'darken'](0.4 * (1.0 - country.z / 100))
      .toHex();
  };

  const getOpacity = (code: string) => {
    return code === 'AQ' ? 0 : 1;
  };

  const handleHover = (code: string) => {
    if (code === 'AQ') return;
    const country = metrics?.find(({ x }) => x === code);
    setTooltipPopup(
      `${countryNames[code] || unknownLabel}: ${formatLongNumber(
        country?.y || 0,
      )} ${visitorsLabel}` as any,
    );
  };

  return (
    <Column
      {...props}
      data-tip=""
      data-for="world-map-tooltip"
      className={fill ? 'stellog-map-frame' : props.className}
      style={
        {
          margin: fill ? 0 : 'auto 0',
          overflow: 'hidden',
          '--map-hover-color': colors.map.hoverColor,
          ...props.style,
        } as CSSProperties
      }
    >
      <ComposableMap
        projection="geoMercator"
        width={800}
        height={fill ? 460 : 600}
        projectionConfig={fill ? { scale: 118, center: [0, 8] } : undefined}
        preserveAspectRatio={fill ? 'xMidYMax meet' : undefined}
        style={fill ? { width: '100%', height: '100%', display: 'block' } : undefined}
      >
        <ZoomableGroup
          zoom={fill ? 1 : 0.8}
          minZoom={fill ? 1 : 0.7}
          center={fill ? [0, 0] : [0, 40]}
        >
          <Geographies geography={`${process.env.basePath || ''}${MAP_FILE}`}>
            {({ geographies }) => {
              return geographies.map(geo => {
                const code = ISO_COUNTRIES[geo.id];

                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    fill={getFillColor(code)}
                    stroke={colors.map.strokeColor}
                    opacity={getOpacity(code)}
                    className={styles.geography}
                    onMouseOver={() => handleHover(code)}
                    onMouseOut={() => setTooltipPopup(null)}
                  />
                );
              });
            }}
          </Geographies>
        </ZoomableGroup>
      </ComposableMap>
      {tooltip && (
        <FloatingTooltip style={{ backgroundColor: 'transparent', padding: 0 }}>
          <Box
            style={{ backgroundColor: 'rgba(0,0,0,0.8)', color: 'white' }}
            padding
            borderRadius="md"
          >
            {tooltip}
          </Box>
        </FloatingTooltip>
      )}
    </Column>
  );
}
