defmodule Minions.Workflow.Model do
  @moduledoc """
  A model name offered when choosing a model for one harness; reasoning effort is
  chosen separately. A model is whatever that harness's CLI takes as `--model`, so the
  same name can be listed under two harnesses. Each harness's models are offered in
  their `position` order.
  """

  require Ash.Query

  use Ash.Resource,
    otp_app: :minions,
    domain: Minions.Workflow,
    data_layer: AshPostgres.DataLayer,
    extensions: [AshTypescript.Resource]

  postgres do
    table "models"
    repo Minions.Repo

    references do
      reference :harness, on_delete: :restrict
    end
  end

  typescript do
    type_name "Model"
  end

  actions do
    defaults [:read, :destroy]

    read :list do
      prepare build(sort: [position: :asc, name: :asc])
    end

    create :create do
      primary? true
      accept [:name, :harness_id]
      # A new model goes last in its harness's list.
      change fn changeset, _context ->
        Ash.Changeset.before_action(changeset, fn changeset ->
          harness_id = Ash.Changeset.get_attribute(changeset, :harness_id)

          last =
            __MODULE__
            |> Ash.Query.filter(harness_id == ^harness_id)
            |> Ash.max!(:position)

          Ash.Changeset.force_change_attribute(changeset, :position, (last || -1) + 1)
        end)
      end
    end

    update :set_position do
      accept [:position]
    end

    # Puts one harness's models in the given order: the ids must be exactly its models.
    action :reorder do
      argument :harness_id, :uuid, allow_nil?: false
      argument :model_ids, {:array, :uuid}, allow_nil?: false

      run fn input, _context ->
        %{harness_id: harness_id, model_ids: ids} = input.arguments

        case Minions.Workflow.Store.transaction(fn -> reorder(harness_id, ids) end) do
          {:ok, :ok} -> :ok
          {:error, error} -> {:error, error}
        end
      end
    end
  end

  attributes do
    uuid_primary_key :id, public?: true

    attribute :name, :string,
      public?: true,
      allow_nil?: false,
      constraints: [trim?: true, match: ~r/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,119}$/]

    attribute :position, :integer, public?: true, allow_nil?: false, default: 0

    create_timestamp :inserted_at
  end

  relationships do
    belongs_to :harness, Minions.Agents.Harness, allow_nil?: false, public?: true
  end

  identities do
    identity :unique_name, [:harness_id, :name], message: "This model is already in the list."
  end

  defp reorder(harness_id, ids) do
    models = __MODULE__ |> Ash.Query.filter(harness_id == ^harness_id) |> Ash.read!()

    if Enum.sort(ids) == Enum.sort(Enum.map(models, & &1.id)) do
      by_id = Map.new(models, &{&1.id, &1})

      for {id, position} <- Enum.with_index(ids),
          model = Map.fetch!(by_id, id),
          model.position != position,
          do: Ash.update!(model, %{position: position}, action: :set_position)

      :ok
    else
      {:error,
       Minions.Workflow.Error.exception(
         code: "stale",
         detail: "The model list changed. Reload and try again."
       )}
    end
  end

  @doc "Adds a model to a harness's list. Call inside a launch's transaction."
  def remember!(harness, name) do
    import Minions.Workflow.Store, only: [find: 2, create: 2]

    unless find(__MODULE__, harness_id: harness.id, name: name),
      do: create(__MODULE__, %{name: name, harness_id: harness.id})

    :ok
  end
end
