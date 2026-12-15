# Built-in examples

From the PAML tutorials on GitHub (https://github.com/abacus-gene/paml-tutorial, GPL-3.0; commit in `../kb/paml-tutorial/SOURCE.txt`).

| File | Source in paml-tutorial | Used for |
|---|---|---|
| `Mx_aln.phy` | `positive-selection/01_protocol_analyses/Mx_aln.phy` | codeml example: codon alignment of the myxovirus resistance (Mx) gene, 10 mammals and 2 birds (data of Hou et al. 2007), as analysed by Álvarez-Carretero, Kapli & Yang (2023) |
| `Mx_duckchicken_rooted.tree` | topology of `positive-selection/01_protocol_analyses/Mx_branch_duckchicken.tree`, rooted between mammals and birds (as `Mx_branch_bird.tree`) | codeml example (branch-site and branch models): duck and chicken branches marked #1 (the tutorial's "duckchicken" hypothesis). Prepare unroots it for codeml, which gives the tutorial's unrooted tree |
| `Mx_primates_clade_rooted.tree` | same rooted tree, primates marked `$1` (not in the tutorial) | clade model C example: the primate clade (stem branch and every branch below it) vs the other branches |
| `Mx_protein_mafft.fasta` | `positive-selection/00_data/alignments_mafft/data1_prot_mafft_aln.fasta` | pal2nal example (protein alignment, TranslatorX + MAFFT); codeml example (protein alignment for site positions, names given the `_Mx` suffix of the codon alignment) |
| `Mx_cds_unaligned.fasta` | `positive-selection/00_data/raw_data/data1/data1_unaln.fasta` | pal2nal example (unaligned CDS) |
| `mtCDNApri_aa.phy` | `mcmctree-approxlnL-aa/00_inp_data/mtCDNApri.phy` | MCMCtree example: 12 mitochondrial proteins of 7 apes (Yang et al. 1998), LG+F+Γ, as in the tutorial |

The pal2nal example uses the tree of `Mx_duckchicken_rooted.tree` with the `_Mx` suffix removed so that the names match the protein alignment and the CDS. The MCMCtree example uses the tutorial's tree and calibrations (B(6, 8) Ma for human–chimpanzee–bonobo, B(12, 16) Ma for the great apes, root ≤ 100 Ma; time unit 100 Myr).

## Precomputed results (`jobs/`)

`jobs/mx_branch.json` and `jobs/mx_clade.json` are finished runs that the **Example** button on the Branch and Clade result pages shows without running anything. They were made with native codeml 4.10.9 from exactly the control files that Prepare writes for these examples (`jobs/make_example_jobs.py` describes the steps):

| Example | Runs | lnL |
|---|---|---|
| Branch models, duck and chicken #1 | M0 · two-ratio · two-ratio with ω₁ = 1 · free-ratio | −12249.403354 · −12223.886238 (ω₀ = 0.2869, ω₁ = 0.7110, the same as the tutorial's `Branch_model_duckchicken`) · −12227.850193 · −12196.727312 |
| Clade model C, primates $1 | C and M2a_rel from starting ω 0.5, 1.5 and 3 | best C −11932.142877 (ω of the divergent class 0.4577 background, 0.1398 primates; 40.0% of sites) vs best M2a_rel −11939.876805; 2ΔlnL = 15.47, df = 1, p = 8.4 × 10⁻⁵. Starting ω 1.5 and 3 end on a lower peak (C −11967.01), which is why the app runs several starting values |

## 3D structure

`AF-P33238-F1-model_v6.pdb` is the AlphaFold DB model of duck (*Anas platyrhynchos*) Mx, UniProt P33238 (https://alphafold.ebi.ac.uk/entry/P33238), © DeepMind Technologies Limited, CC BY 4.0, unchanged. The result viewers load it with their example (sites with P ≥ 0.95, rainbow colouring; *pLDDT* colouring shows the model confidence). Duck_Mx of the example alignment matches it at 100% identity over all 721 residues.
