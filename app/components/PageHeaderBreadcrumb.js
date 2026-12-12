// Breadcrumb "Categoria / Subtítulo" exibido acima do h1 de cada página,
// reaproveitando os textos definidos no reskin (files/rework/shared.js, PAGE_META).
export default function PageHeaderBreadcrumb({ categoria, titulo }) {
  return (
    <p className="text-[10px] uppercase tracking-widest text-gray-600 mb-0.5">
      {categoria} <span className="text-gray-700">/</span>{" "}
      <span className="text-blue-400">{titulo}</span>
    </p>
  );
}
