import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../state/app_state.dart';

class FinanzasTab extends StatelessWidget {
  const FinanzasTab({super.key});

  Future<void> _openNewMov(BuildContext context, AppState app, String tipo) async {
    final descCtrl = TextEditingController();
    final valCtrl = TextEditingController();
    String metodo = 'Efectivo';

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(20, 8, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                tipo == 'ingreso' ? 'Registrar ingreso extra' : 'Registrar gasto',
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: descCtrl,
                decoration: const InputDecoration(labelText: 'Concepto / Descripción *'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: valCtrl,
                keyboardType: TextInputType.number,
                decoration: const InputDecoration(labelText: 'Valor en COP \$ *'),
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: metodo,
                decoration: const InputDecoration(labelText: 'Método de pago'),
                items: const [
                  DropdownMenuItem(value: 'Efectivo', child: Text('Efectivo')),
                  DropdownMenuItem(value: 'Nequi', child: Text('Nequi')),
                  DropdownMenuItem(value: 'Transferencia', child: Text('Transferencia')),
                ],
                onChanged: (v) => setModalState(() => metodo = v ?? 'Efectivo'),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () async {
                  final monto = num.tryParse(valCtrl.text.replaceAll(RegExp(r'[^0-9]'), '')) ?? 0;
                  if (descCtrl.text.trim().isEmpty || monto <= 0) return;
                  await app.addMovimiento({
                    'id': 'mov-${DateTime.now().millisecondsSinceEpoch}',
                    'tipo': tipo,
                    'descripcion': descCtrl.text.trim(),
                    'valor': monto,
                    'monto': monto,
                    'metodo': metodo,
                    'fecha': AppState.todayIso(),
                  });
                  if (ctx.mounted) Navigator.pop(ctx);
                },
                child: const Text('Guardar movimiento'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final app = context.watch<AppState>();
    final hoy = AppState.todayIso();

    final citasPagadasHoy = app.citas.where((c) {
      final est = c['estado']?.toString() ?? '';
      return c['fecha'] == hoy &&
          (est == 'pagada' || est == 'completada') &&
          c['cortesia'] != true;
    });
    final ingServicios = citasPagadasHoy.fold<num>(
      0,
      (acc, c) => acc + (num.tryParse('${c['precio']}') ?? 0),
    );

    final movsHoy = app.movimientos.where((m) => m['fecha'] == hoy).toList();
    final ingExtras = movsHoy
        .where((m) => m['tipo'] == 'ingreso')
        .fold<num>(0, (a, m) => a + (num.tryParse('${m['valor'] ?? m['monto']}') ?? 0));
    final gastosHoy = movsHoy
        .where((m) => m['tipo'] == 'gasto')
        .fold<num>(0, (a, m) => a + (num.tryParse('${m['valor'] ?? m['monto']}') ?? 0));
    final totalIng = ingServicios + ingExtras;
    final ganancia = totalIng - gastosHoy;

    return RefreshIndicator(
      onRefresh: app.refreshAdminFromCloud,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
        children: [
          Row(
            children: [
              Expanded(
                child: _kpi(context, 'Ingresos hoy', AppState.cop(totalIng), Colors.green),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _kpi(context, 'Gastos hoy', AppState.cop(gastosHoy), Colors.redAccent),
              ),
            ],
          ),
          const SizedBox(height: 10),
          _kpi(
            context,
            'Balance neto del día',
            AppState.cop(ganancia),
            Theme.of(context).colorScheme.primary,
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: FilledButton.icon(
                  onPressed: () => _openNewMov(context, app, 'ingreso'),
                  icon: const Icon(Icons.add_circle_outline),
                  label: const Text('Ingreso'),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _openNewMov(context, app, 'gasto'),
                  icon: const Icon(Icons.remove_circle_outline),
                  label: const Text('Gasto'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 18),
          const Text(
            'Movimientos recientes',
            style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          if (app.movimientos.isEmpty)
            const Card(
              child: Padding(
                padding: EdgeInsets.all(22),
                child: Text('No hay movimientos registrados.', textAlign: TextAlign.center),
              ),
            )
          else
            ...app.movimientos.take(30).map((m) {
              final esGasto = m['tipo'] == 'gasto';
              final val = num.tryParse('${m['valor'] ?? m['monto']}') ?? 0;
              return Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: (esGasto ? Colors.redAccent : Colors.green)
                        .withValues(alpha: 0.16),
                    child: Icon(
                      esGasto ? Icons.arrow_downward : Icons.arrow_upward,
                      color: esGasto ? Colors.redAccent : Colors.green,
                    ),
                  ),
                  title: Text(
                    m['descripcion']?.toString() ?? 'Movimiento',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  subtitle: Text('${m['fecha'] ?? ''} · ${m['metodo'] ?? 'Efectivo'}'),
                  trailing: Text(
                    '${esGasto ? '-' : '+'} ${AppState.cop(val)}',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      color: esGasto ? Colors.redAccent : Colors.green,
                    ),
                  ),
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _kpi(BuildContext context, String label, String value, Color accent) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: const TextStyle(fontSize: 12.5)),
            const SizedBox(height: 6),
            Text(
              value,
              style: TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w800,
                color: accent,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
