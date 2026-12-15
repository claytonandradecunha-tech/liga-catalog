-- Taxonomia inicial. Gerado por scripts/print-taxonomy-sql.mjs.
begin;
insert into public.liga_segments (slug, name, description, sort_order, is_published) values
('formandos', 'Formandos', 'Camisetas, moletons e jaquetas college para marcar o último ano da turma.', 0, true),
('esportivo', 'Esportivo', 'Uniformes personalizados para equipes e modalidades esportivas.', 1, true),
('interclasse', 'Interclasse', 'Camisetas personalizadas para representar a turma nos jogos escolares.', 2, true),
('fitness', 'Fitness', 'Camisas e tops personalizados para academias, grupos e equipes de treino.', 3, true),
('corporativo', 'Corporativo', 'Camisetas, polos, camisas sociais e uniformes operacionais para sua empresa.', 4, true),
('artes-marciais', 'Artes marciais', 'Rash guards, camisetas e conjuntos para equipes e academias de luta.', 5, true),
('acessorios', 'Acessórios', 'Sacochilas, ecobags e bandeiras personalizadas para equipes, turmas e eventos.', 6, true)
on conflict (slug) do nothing;
insert into public.liga_categories (segment_slug, slug, name, sort_order, is_published) values
('formandos', 'camisetas-oversized', 'Camiseta oversized', 0, true),
('formandos', 'camisetas-tradicionais', 'Camiseta tradicional', 1, true),
('formandos', 'jaquetas-college', 'Jaqueta college', 2, true),
('formandos', 'moletons', 'Moletom', 3, true),
('esportivo', 'basquete', 'Basquete', 0, true),
('esportivo', 'corrida', 'Corrida', 1, true),
('esportivo', 'futebol', 'Futebol', 2, true),
('esportivo', 'patins', 'Patins', 3, true),
('esportivo', 'pesca', 'Pesca', 4, true),
('esportivo', 'tenis-de-mesa', 'Tênis de mesa', 5, true),
('esportivo', 'volei', 'Vôlei', 6, true),
('interclasse', 'camisetas', 'Camiseta', 0, true),
('fitness', 'camisas', 'Camisa', 0, true),
('fitness', 'tops', 'Top', 1, true),
('corporativo', 'calcas', 'Calça', 0, true),
('corporativo', 'camisas-polo', 'Camisa polo', 1, true),
('corporativo', 'camisas-sociais', 'Camisa social', 2, true),
('corporativo', 'camisetas', 'Camiseta', 3, true),
('corporativo', 'uniformes-operacionais', 'Uniforme operacional', 4, true),
('artes-marciais', 'camisetas', 'Camiseta', 0, true),
('artes-marciais', 'conjuntos', 'Conjunto', 1, true),
('artes-marciais', 'fight-sports', 'Fight sports', 2, true),
('artes-marciais', 'rash-guards', 'Rash guard', 3, true),
('acessorios', 'bandeiras', 'Bandeira', 0, true),
('acessorios', 'ecobags', 'Ecobag', 1, true),
('acessorios', 'sacochilas', 'Sacochila', 2, true)
on conflict (segment_slug, slug) do nothing;
commit;
