// Restrict table identifiers to Firebase project names and numeric GA4 IDs.
// The actual campaign label is always a bound parameter.
export function engagementQuery(
  project: string,
  property: string,
  label: string,
  location: string,
) {
  if (
    !/^[a-z][a-z0-9-]{3,61}[a-z0-9]$/.test(project) ||
    !/^\d+$/.test(property) ||
    !label
  )
    throw Error("Invalid analytics scope");
  const table = "`" + project + ".analytics_" + property + ".events_*`";
  return {
    location,
    useLegacySql: false,
    maximumBytesBilled: "100000000",
    timeoutMs: 6000,
    parameterMode: "NAMED",
    queryParameters: [
      {
        name: "campaign",
        parameterType: { type: "STRING" },
        parameterValue: { value: label },
      },
    ],
    query: `SELECT platform, event_name, COUNT(*) FROM ${table}
 WHERE _TABLE_SUFFIX BETWEEN FORMAT_DATE('%Y%m%d', DATE_SUB(CURRENT_DATE(), INTERVAL 6 DAY)) AND FORMAT_DATE('%Y%m%d',CURRENT_DATE())
 AND event_name IN ('notification_receive','notification_open','notification_dismiss','notification_foreground')
 AND EXISTS (SELECT 1 FROM UNNEST(event_params) p WHERE p.key='label' AND p.value.string_value=@campaign)
 GROUP BY platform,event_name ORDER BY platform,event_name`,
  };
}
