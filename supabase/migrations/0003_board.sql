-- Board mode: group versions from one "Generate all" run and tag their source.
alter table render_versions
  add column batch_id        uuid,
  add column generator_label text,
  add column source          text not null default 'revise';

create index render_versions_batch_idx on render_versions(batch_id);
