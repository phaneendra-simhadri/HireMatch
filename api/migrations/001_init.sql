CREATE EXTENSION IF NOT EXISTS vector;

-- Vectors from different models cannot be compared, so a database belongs to exactly one model.
CREATE TABLE embedding_space (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  model    text NOT NULL
);

CREATE TABLE jobs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title       text NOT NULL,
  company     text NOT NULL,
  location    text NOT NULL,
  remote      boolean NOT NULL,
  min_years   integer NOT NULL CHECK (min_years >= 0),
  description text NOT NULL,
  embedding   vector(768) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE job_requirements (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  job_id    bigint NOT NULL REFERENCES jobs ON DELETE CASCADE,
  text      text NOT NULL,
  embedding vector(768) NOT NULL
);
CREATE INDEX ON job_requirements (job_id);

CREATE TABLE candidates (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL,
  headline   text NOT NULL,
  location   text NOT NULL,
  years      integer NOT NULL CHECK (years >= 0),
  embedding  vector(768) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One row per line of a profile. These lines are the only evidence an explanation may use.
CREATE TABLE candidate_facts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  candidate_id bigint NOT NULL REFERENCES candidates ON DELETE CASCADE,
  text         text NOT NULL,
  embedding    vector(768) NOT NULL
);
CREATE INDEX ON candidate_facts (candidate_id);

CREATE INDEX candidates_embedding_idx ON candidates USING hnsw (embedding vector_cosine_ops);
CREATE INDEX jobs_embedding_idx ON jobs USING hnsw (embedding vector_cosine_ops);
