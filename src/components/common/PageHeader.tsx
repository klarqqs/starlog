import { Column, Grid, Heading, Icon, Row, Text } from '@umami/react-zen';
import type { ReactNode } from 'react';
import { LinkButton } from './LinkButton';

export function PageHeader({
  title,
  titleSuffix,
  description,
  label,
  icon,
  mark,
  showBorder = true,
  titleHref,
  compact = false,
  children,
}: {
  title: string;
  titleSuffix?: ReactNode;
  description?: string;
  label?: ReactNode;
  icon?: ReactNode;
  /** Logo shown immediately before the title. */
  mark?: ReactNode;
  showBorder?: boolean;
  titleHref?: string;
  /** Matches the Realtime and Events gap under the title. */
  compact?: boolean;
  allowEdit?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <Grid
      columns={{ base: '1fr', md: '1fr 1fr' }}
      className={compact ? 'stellog-page-head' : undefined}
      paddingTop="6"
      paddingBottom={compact ? '0' : '6'}
      marginBottom={compact ? undefined : '6'}
      border={showBorder ? 'bottom' : undefined}
    >
      <Row alignItems="center" gap="3">
        {mark}
        <Column gap="2" style={{ minWidth: 0 }}>
          {label}
          <Row alignItems="center" gap="3">
            {icon && (
              <Icon size="md" color="muted">
                {icon}
              </Icon>
            )}
            {title && titleHref ? (
              <LinkButton href={titleHref} variant="quiet">
                <Heading size={{ base: 'lg', md: '2xl', lg: '3xl' }}>{title}</Heading>
              </LinkButton>
            ) : (
              title && <Heading size={{ base: 'lg', md: '2xl', lg: '3xl' }}>{title}</Heading>
            )}
            {titleSuffix && (
              <Row alignItems="center" alignSelf="center" style={{ flexShrink: 0 }}>
                {titleSuffix}
              </Row>
            )}
          </Row>
          {description && (
            <Text color="muted" truncate style={{ maxWidth: 600 }} title={description}>
              {description}
            </Text>
          )}
        </Column>
      </Row>
      <Row justifyContent="flex-end" alignItems="center" gap="3">
        {children}
      </Row>
    </Grid>
  );
}
