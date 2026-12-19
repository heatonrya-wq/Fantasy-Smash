-- Handicaps can be part of a step, such as a 0.25-step home boost. real holds quarters exactly and reads back as a number.
alter table set_locked_settings alter column home_handicap type real;
alter table game_participants alter column handicap type real;
