-- Owners vote with a verified email. Phone verification comes back with step 2.1.
create or replace view current_shares as
select distinct ft.user_id, m.cpu_team_id, re.fighter_id
from roster_entries re
join fantasy_teams ft on ft.id = re.fantasy_team_id
join cpu_team_memberships m on m.fighter_id = re.fighter_id and m.to_week is null
join users u on u.id = ft.user_id
where re.released_at is null and u.status = 'active' and u.email_verified;
